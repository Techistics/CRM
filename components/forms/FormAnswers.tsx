import { readFormAnswers } from '@/lib/forms/form-answers'

export function FormAnswers({ answers }: { answers: unknown }) {
  const formAnswers = readFormAnswers(answers)
  if (formAnswers.length === 0) return null

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-[#0f172a]">
      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Form answers</h2>
      <dl className="grid gap-4 sm:grid-cols-2">
        {formAnswers.map((answer) => (
          <div key={answer.key} className="min-w-0 space-y-0.5">
            <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{answer.label}</dt>
            <dd className="whitespace-pre-wrap break-words text-sm text-slate-700 dark:text-slate-300">
              {String(answer.value)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
