import type { FastifyInstance } from 'fastify';
import type { Config } from '../config.ts';
import { requireAccount } from '../auth/sessions.ts';
import { GameError } from '../errors.ts';
import { raidLabSchema, simulateRaidLab } from '../services/raidLab.ts';

/** Not registered at all on production or when dev login is disabled. */
export function raidLabRoutes(app:FastifyInstance, config:Pick<Config,'NODE_ENV'|'devLoginEnabled'>) {
  if(config.NODE_ENV==='production'||!config.devLoginEnabled)return;
  app.post('/api/dev/raid-lab/run',{config:{rateLimit:{max:6,timeWindow:'1 minute'}}},async(req,reply)=>{
    requireAccount(req);
    const parsed=raidLabSchema.safeParse(req.body);
    if(!parsed.success)throw new GameError('invalid_request');
    reply.header('Cache-Control','no-store');
    return simulateRaidLab(parsed.data);
  });
}
