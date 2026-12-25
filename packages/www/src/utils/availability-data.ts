/** The answer of the account server's `GET /availability` at the last run of its generator. A module of the build only. */
import file from '../data/availability.json';
import type { Availability } from './availability';

export const AVAILABILITY = file as Availability;
