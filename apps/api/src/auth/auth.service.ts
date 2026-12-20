import { createHash, randomBytes } from 'crypto';
import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { LoginSchema, RegisterSchema, type AuthUser } from '@oracle/contracts';
import { AUTH_COOKIE_ACCESS, AUTH_COOKIE_REFRESH } from '@oracle/shared';
import type { Response } from 'express';

const ACCESS_TTL = process.env.JWT_EXPIRES_IN ?? '15m';
const REFRESH_TTL_DAYS = 30;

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
    private readonly jwt: JwtService
  ) {}

  async register(body: unknown, res: Response): Promise<AuthUser> {
    const input = RegisterSchema.parse(body);
    const existing = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (existing) throw new ConflictException('Email already registered');

    const passwordHash = await bcrypt.hash(input.password, 10);
    const user = await this.prisma.user.create({
      data: { email: input.email, name: input.name, passwordHash },
    });
    await this.issueTokens(user.id, res);
    return this.toAuthUser(user);
  }

  async login(body: unknown, res: Response): Promise<AuthUser> {
    const input = LoginSchema.parse(body);
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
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
    await this.prisma.refreshToken.delete({ where: { id: stored.id } });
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
