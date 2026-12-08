import RulesEditor from "@/components/RulesEditor";
import { AUTO_CONFIDENCE_THRESHOLD, config } from "@/lib/config";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function Rules() {
  const rules = await getStore().listRules();
  return (
    <div className="h-full overflow-y-auto px-6 py-5">
      <div className="mx-auto max-w-3xl">
        <h1 className="text-sm font-semibold text-neutral-100">Rules</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Plain-English <b>When</b> / <b>Do</b> cards. Every rule starts in <b>review</b>: a match only tags the draft.
          A rule in <b>auto</b> sends on its own only when Claude is at least {AUTO_CONFIDENCE_THRESHOLD} confident it
          applies and the daily cap (MAX_AUTO_SENDS_PER_DAY, now {config.maxAutoSendsPerDay}) is not used up. Every outcome is logged in Activity.
          {config.maxAutoSendsPerDay === 0 && (
            <span className="text-amber-300"> MAX_AUTO_SENDS_PER_DAY is 0, so nothing is ever auto-sent.</span>
          )}
        </p>
        <RulesEditor initial={rules} />
      </div>
    </div>
  );
}
