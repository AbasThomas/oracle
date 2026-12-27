import { createHash, randomBytes } from 'crypto';
import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import {
  ChangePasswordSchema,
  DeleteAccountSchema,
  LoginSchema,
  RegisterSchema,
  UpdateProfileSchema,
  type AuthUser,
} from '@oracle/contracts';
import { RateLimitStore } from '../common/rate-limit.store';
import { AUTH_COOKIE_ACCESS, AUTH_COOKIE_REFRESH } from '@oracle/shared';
import type { Response } from 'express';

const ACCESS_TTL = process.env.JWT_EXPIRES_IN ?? '15m';
const REFRESH_TTL_DAYS = 30;
// Enough for someone mistyping, far too few for guessing passwords.
const PASSWORD_TRIES = 10;
const PASSWORD_WINDOW_MS = 15 * 60 * 1000;

interface AccessPayload {
  sub: string;
  email: string;
}

interface RefreshPayload extends AccessPayload {
  type: 'refresh';
  jti: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly rateLimit: RateLimitStore
  ) {}

  async register(body: unknown, res: Response): Promise<AuthUser> {
    const input = RegisterSchema.parse(body);
    const existing = await this.findByEmail(input.email);
    if (existing) throw new ConflictException('Email already registered');

    const passwordHash = await bcrypt.hash(input.password, 10);
    const user = await this.prisma.user.create({
      data: { email: input.email.toLowerCase(), name: input.name, passwordHash },
    });
    await this.issueTokens(user.id, res);
    return this.toAuthUser(user);
  }

  async login(body: unknown, res: Response): Promise<AuthUser> {
    const input = LoginSchema.parse(body);
    await this.limitPasswordTries(`login:${input.email.toLowerCase()}`);
    const user = await this.findByEmail(input.email);
    if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    await this.issueTokens(user.id, res);
    return this.toAuthUser(user);
  }

  async refresh(refreshToken: string | undefined, res: Response): Promise<AuthUser> {
    if (!refreshToken) throw new UnauthorizedException('Missing refresh token');
    let payload: RefreshPayload;
    try {
      payload = this.jwt.verify<RefreshPayload>(refreshToken);
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }
    if (payload.type !== 'refresh') throw new UnauthorizedException('Invalid token type');

    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: this.hashToken(refreshToken) },
    });
    if (!stored || stored.expiresAt < new Date() || stored.userId !== payload.sub) {
      throw new UnauthorizedException('Refresh token revoked or expired');
    }

    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user) throw new UnauthorizedException('User not found');

    // Rotate refresh token
    // Two tabs can refresh at the same moment: only the one that removes the token gets a new pair.
    const { count } = await this.prisma.refreshToken.deleteMany({ where: { id: stored.id } });
    if (count === 0) throw new UnauthorizedException('Refresh token already used');
    await this.issueTokens(user.id, res);
    return this.toAuthUser(user);
  }

  async logout(refreshToken: string | undefined, res: Response): Promise<void> {
    if (refreshToken) {
      await this.prisma.refreshToken
        .deleteMany({ where: { tokenHash: this.hashToken(refreshToken) } })
        .catch(() => undefined);
    }
    this.clearAuthCookies(res);
  }

  async me(userId: string): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');
    return this.toAuthUser(user);
  }

  async updateProfile(userId: string, body: unknown): Promise<AuthUser> {
    const { name } = UpdateProfileSchema.parse(body);
    return this.toAuthUser(await this.prisma.user.update({ where: { id: userId }, data: { name } }));
  }

  /** Signs every other device out, and keeps this one signed in. */
  async changePassword(userId: string, body: unknown, res: Response): Promise<AuthUser> {
    const input = ChangePasswordSchema.parse(body);
    const user = await this.confirmPassword(userId, input.currentPassword);
    const passwordHash = await bcrypt.hash(input.newPassword, 10);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
      this.prisma.refreshToken.deleteMany({ where: { userId } }),
    ]);
    await this.issueTokens(userId, res);
    return this.toAuthUser(user);
  }

  /** Removes the person and, through the database relations, every decision and investigation of theirs. */
  async deleteAccount(userId: string, body: unknown, res: Response): Promise<void> {
    const input = DeleteAccountSchema.parse(body);
    await this.confirmPassword(userId, input.password);
    await this.prisma.user.delete({ where: { id: userId } });
    this.clearAuthCookies(res);
  }

  // 403 rather than 401: the session is fine, so the website must not sign them out.
  private async confirmPassword(userId: string, password: string) {
    await this.limitPasswordTries(`confirm:${userId}`);
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');
    if (!(await bcrypt.compare(password, user.passwordHash))) {
      throw new ForbiddenException('That password is not right');
    }
    return user;
  }

  private async limitPasswordTries(key: string): Promise<void> {
    if (await this.rateLimit.hit(`password:${key}`, PASSWORD_WINDOW_MS, PASSWORD_TRIES)) return;
    throw new HttpException('Too many attempts. Please try again later.', HttpStatus.TOO_MANY_REQUESTS);
  }

  /** Ada@x.com and ada@x.com are the same person. */
  private findByEmail(email: string) {
    return this.prisma.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' } } });
  }

  async verifyAccessToken(token: string): Promise<AccessPayload> {
    try {
      return this.jwt.verify<AccessPayload>(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
  }

  private async issueTokens(userId: string, res: Response): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const accessToken = await this.jwt.signAsync(
      { sub: user.id, email: user.email },
      { expiresIn: ACCESS_TTL }
    );
    const jti = randomBytes(16).toString('hex');
    const refreshToken = await this.jwt.signAsync(
      { sub: user.id, email: user.email, type: 'refresh', jti } satisfies RefreshPayload,
      { expiresIn: `${REFRESH_TTL_DAYS}d` }
    );

    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: this.hashToken(refreshToken),
        expiresAt: new Date(Date.now() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000),
      },
    });

    const isProd = process.env.NODE_ENV === 'production';
    res.cookie(AUTH_COOKIE_ACCESS, accessToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      maxAge: 15 * 60 * 1000,
      path: '/',
    });
    res.cookie(AUTH_COOKIE_REFRESH, refreshToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      maxAge: REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000,
      path: '/',
    });
  }

  private clearAuthCookies(res: Response): void {
    res.clearCookie(AUTH_COOKIE_ACCESS, { path: '/' });
    res.clearCookie(AUTH_COOKIE_REFRESH, { path: '/' });
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private toAuthUser(user: {
    id: string;
    email: string;
    name: string;
    avatarUrl: string | null;
    createdAt: Date;
  }): AuthUser {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      createdAt: user.createdAt.toISOString(),
    };
  }
}
