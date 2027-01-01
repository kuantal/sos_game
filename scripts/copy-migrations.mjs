import { cpSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const destination = resolve('dist-server/server/migrations');
mkdirSync(destination, { recursive: true });
cpSync(resolve('server/migrations'), destination, { recursive: true });
