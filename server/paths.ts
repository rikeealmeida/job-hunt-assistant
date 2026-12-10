import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
export const APP_DIR = resolve(here, '..')
export const ROOT = APP_DIR
export const CONTENT = resolve(ROOT, 'content')
export const CHALLENGES = resolve(ROOT, 'challenges')
/** ESTUDOS_DATA permite rodar uma cópia isolada (testes de ponta a ponta) sem tocar no banco real. */
export const DATA = process.env.ESTUDOS_DATA ? resolve(process.env.ESTUDOS_DATA) : resolve(ROOT, 'data')
