import {
  Body, CanActivate, Controller, ExecutionContext, Get, HttpException, Injectable, Post, Res,
  SetMetadata, UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { IsString, MaxLength } from 'class-validator';
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Request, Response } from 'express';
import { env } from './env.js';

const scryptAsync = promisify(scrypt) as (secret: string, salt: string, length: number) => Promise<Buffer>;

export const newPin = () => String(randomInt(1_000_000)).padStart(6, '0');

export async function hashPin(pin: string) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${(await scryptAsync(pin, salt, 32)).toString('hex')}`;
}

export async function checkPin(pin: string, stored: string) {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(await scryptAsync(pin, salt, 32), Buffer.from(hash, 'hex'));
}

const sha = (value: string) => createHash('sha256').update(value).digest();
const sameText = (a: string, b: string) => timingSafeEqual(sha(a), sha(b));
export const validAdminPassword = (password: string) => sameText(password, env.adminPassword);

// shortcut: failures are counted in memory per account, use a shared store if the backend ever runs as several processes
const failures = new Map<string, { count: number; until: number }>();

export async function limitedLogin(account: string, message: string, attempt: () => Promise<boolean>) {
  const now = Date.now();
  for (const [key, f] of failures) if (f.until < now) failures.delete(key);
  const entry = failures.get(account) ?? { count: 0, until: now + 5 * 60_000 };
  if (entry.count >= 10) throw new HttpException(message, 429);
  // Counted before checking, so parallel guesses cannot slip past the limit.
  entry.count++;
  failures.set(account, entry);
  const ok = await attempt();
  if (ok) failures.delete(account);
  return ok;
}

type Role = 'admin' | 'student' | 'guest';

@Injectable()
export class Auth {
  constructor(private readonly jwt: JwtService) {}

  signIn(res: Response, cookie: string, role: Role, sub: string, days: number) {
    res.cookie(cookie, this.jwt.sign({ sub, role }, { expiresIn: `${days}d` }), {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.production,
      maxAge: days * 86_400_000,
    });
  }

  /** The signed-in id for this cookie and role, or null. */
  who(req: Request, cookie: string, role: Role): string | null {
    const pair = (req.headers.cookie ?? '').split(';').find((p) => p.trim().startsWith(`${cookie}=`));
    if (!pair) return null;
    try {
      const token = this.jwt.verify<{ sub: string; role: Role }>(pair.slice(pair.indexOf('=') + 1));
      return token.role === role ? token.sub : null;
    } catch {
      return null;
    }
  }
}

export const Public = () => SetMetadata('public', true);

/** Every route needs the admin unless it is marked @Public(). */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly auth: Auth, private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext) {
    if (this.reflector.getAllAndOverride<boolean>('public', [context.getHandler(), context.getClass()])) return true;
    if (this.auth.who(context.switchToHttp().getRequest(), 'admin', 'admin')) return true;
    throw new UnauthorizedException('Please log in');
  }
}

class AdminLoginDto {
  @IsString() @MaxLength(200) email: string;
  @IsString() @MaxLength(200) password: string;
}

@Controller('admin')
export class AdminAuthController {
  constructor(private readonly auth: Auth) {}

  @Public()
  @Post('login')
  async login(@Body() dto: AdminLoginDto, @Res({ passthrough: true }) res: Response) {
    const ok = await limitedLogin('admin', 'Too many tries. Wait 5 minutes and try again.', async () => {
      const email = sameText(dto.email.trim().toLowerCase(), env.adminEmail);
      return validAdminPassword(dto.password) && email;
    });
    if (!ok) throw new UnauthorizedException('Wrong email or password');
    this.auth.signIn(res, 'admin', 'admin', 'admin', 7);
    return { ok: true };
  }

  @Public()
  @Post('logout')
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie('admin');
    return { ok: true };
  }

  @Get('me')
  me() {
    return { email: env.adminEmail };
  }
}
