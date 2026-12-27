import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/decorators';

/** Answers as soon as the server is up. Hosts and the website use it to tell "waking" from "broken". */
@Controller('health')
export class HealthController {
  @Public()
  @Get()
  check() {
    return { ok: true };
  }
}
