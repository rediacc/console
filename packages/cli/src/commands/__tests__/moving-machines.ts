/**
 * The two machines of a `repo migrate`, for tests that look at something else than the move itself: they answer the calls about
 * it as the real ones do. The app is on `from` until its job has run, and then in its place on the other one.
 */
import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';

interface MachineCall {
  functionName: string;
  machineName?: string;
  datastore?: string;
  params?: Record<string, unknown>;
}

const UNTIL = '2027-01-01T20:15:00Z';
const EARLIEST = '2027-01-03T09:15:00Z';

export class MovingMachines {
  private readonly steps = new Map<string, 'released' | 'started'>();

  /** @param guidOf the GUID of a repository by its name in the config */
  constructor(
    private readonly from: string,
    private readonly guidOf: (name: string) => string
  ) {}

  private noteOf(call: MachineCall): object {
    const name = String(call.params?.repository);
    const guid = this.guidOf(name);
    const step = this.steps.get(guid);
    const place = { guid, name, place: 'there', command: null };
    return {
      state: 'aside',
      kept: {
        guid,
        datastore: call.datastore ?? WK_DATASTORE_PATH,
        until: step === 'started' ? UNTIL : null,
        earliestEnd: step === 'started' ? EARLIEST : null,
        endless: false,
      },
      move: { to: String(call.params?.to), step, keepSource: false, family: [place], needs: [] },
    };
  }

  /** The output of a call about the move; undefined for any other call. `measured`: what the job says of its copies. */
  answer(call: MachineCall, measured: object = { phases: [] }): string | undefined {
    const repository = String(call.params?.repository);
    const guid = this.guidOf(repository);
    switch (call.functionName) {
      case 'repository_deleted_list': {
        // This one is asked for by its GUID.
        const isHere = call.machineName === this.from && !this.steps.has(repository);
        return JSON.stringify({ deleted: [], error: null, lives: isHere, arriving: [] });
      }
      case 'repository_migrate':
        if (call.params?.firstCopyOnly !== true) this.steps.set(guid, 'released');
        return JSON.stringify({
          migrate_result: {
            ...measured,
            ...(this.steps.has(guid) && { source: this.noteOf(call) }),
          },
        });
      case 'repository_move_confirm':
        this.steps.set(guid, 'started');
        return JSON.stringify(this.noteOf(call));
      case 'repository_limits_show':
        return JSON.stringify({ version: 1 });
      default:
        return undefined;
    }
  }
}
