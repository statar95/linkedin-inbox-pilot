import Queue from "@/components/Queue";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function Home() {
  const store = getStore();
  const [items, rules] = await Promise.all([store.listQueue(), store.listRules()]);
  return <Queue initial={items} ruleNames={Object.fromEntries(rules.map((r) => [r.id, r.name]))} />;
}
