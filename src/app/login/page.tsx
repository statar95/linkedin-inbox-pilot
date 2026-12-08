export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <div className="flex h-full items-center justify-center">
      <form method="post" action="/api/login" className="w-72 space-y-3">
        <h1 className="text-lg font-semibold text-neutral-100">Inbox Pilot</h1>
        <input
          type="password"
          name="password"
          autoFocus
          placeholder="Password"
          className="w-full rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm outline-none focus:border-neutral-500"
        />
        {error && <p className="text-sm text-rose-400">Wrong password.</p>}
        <button className="w-full rounded-md bg-neutral-100 px-3 py-2 text-sm font-medium text-neutral-900 hover:bg-white">
          Sign in
        </button>
      </form>
    </div>
  );
}
