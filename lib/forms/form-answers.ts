export type FormAnswer = {
  key: string
  label: string
  value: string | number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function readFormAnswers(rawDataOrAnswers: unknown): FormAnswer[] {
  let answers: unknown = rawDataOrAnswers
  if (!Array.isArray(answers)) {
    if (!isRecord(rawDataOrAnswers) || !isRecord(rawDataOrAnswers.form)) return []
    answers = rawDataOrAnswers.form.answers
  }
  if (!Array.isArray(answers)) return []

  return answers.filter(
    (answer): answer is FormAnswer =>
      isRecord(answer) &&
      typeof answer.key === 'string' &&
      typeof answer.label === 'string' &&
      (typeof answer.value === 'string' || typeof answer.value === 'number'),
  )
}
