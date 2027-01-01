/** The line that tells the model which one it is: a model does not know its own name, or says that of another. */
import { CLAUDE_MODELS, isRediaccProfile, type Profile } from '@rediacc/shared/ai';

/** The most characters of a model's name: a person types it into the profile. */
const NAME_MAX = 80;

/** The name of the model a profile runs on, as the page shows it: its display name, else its id. */
function modelNameOf(model: string): string {
  // The price table writes `anthropic/claude-sonnet-5.6`, Anthropic itself `claude-sonnet-5-6`.
  const id = model.replace(/^anthropic\//, '').replaceAll('.', '-');
  const known = CLAUDE_MODELS.find((entry) => entry.id === id)?.displayName;
  return known ?? model.replaceAll(/[^\w.:@/+ -]/g, '').slice(0, NAME_MAX);
}

/** Who answers in this chat. It says nothing of the person, and is the same for a whole conversation on one profile. */
export function modelLine(profile: Pick<Profile, 'model' | 'preset' | 'baseURL'>): string {
  const from = isRediaccProfile(profile)
    ? 'provided by Rediacc AI'
    : "with the organization's own key";
  return `You are the AI assistant of Rediacc, running on the model ${modelNameOf(profile.model)}, ${from}. Say so only when asked who you are or which model, and call no tool for it.`;
}
