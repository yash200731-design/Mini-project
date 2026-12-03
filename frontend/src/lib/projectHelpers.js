/**
 * Embeds an optional tech stack tag at the end of a project description
 * when saving directly via Supabase fallback.
 */
export function formatDescriptionWithTechStack(description, techStack) {
  const cleanDesc = description ? description.trim() : ''
  const cleanTech = techStack ? techStack.trim() : ''
  if (!cleanTech) return cleanDesc || null
  const tag = `[Tech Stack: ${cleanTech}]`
  return cleanDesc ? `${cleanDesc}\n\n${tag}` : tag
}

/**
 * Extracts an embedded `[Tech Stack: ...]` suffix from a raw project description.
 */
export function parseDescriptionAndTechStack(rawDescription) {
  if (!rawDescription) return { description: '', tech_stack: null }
  const regex = /\[Tech Stack:\s*(.*?)\]$/s
  const match = rawDescription.match(regex)
  if (match) {
    const techStack = match[1].trim()
    const description = rawDescription.replace(regex, '').trim()
    return { description, tech_stack: techStack || null }
  }
  return { description: rawDescription.trim(), tech_stack: null }
}
