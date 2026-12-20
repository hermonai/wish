/** Rank only installed tool models that fit the available memory budget. */
const preferred = ['qwen3.8:27b-dflash2-nvfp4', 'qwen3.5:4b-mxfp8', 'gemma4:e4b-mlx', 'gemma4:12b-nvfp4']

function local(model) {
  return model && !model.remote_host && !model.remote_model
}

/**
 * @param {unknown} catalog - Ollama tags response.
 * @param {string | undefined} choice - Exact installed name if pinned by the person.
 * @param {number} memory - Physical RAM, in bytes.
 * @returns {string[]} Candidates in launch order.
 */
export function candidates(catalog, choice, memory) {
  if (!Array.isArray(catalog?.models)) throw new Error('Invalid Ollama model listing.')
  const rank = name => {
    const index = preferred.indexOf(name)
    return index < 0 ? preferred.length : index
  }
  return catalog.models.filter(model => local(model)
    && typeof model.name === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,127}$/.test(model.name)
    && !/cloud|\.\./i.test(model.name)
    && Number.isSafeInteger(model.size) && model.size > 0
    && (choice ? choice === model.name : model.size < memory * 0.7))
    .sort((a, b) => rank(a.name) - rank(b.name) || b.size - a.size)
    .map(model => model.name)
}

/**
 * @param {unknown} details - A local Ollama show response.
 * @returns {boolean} Whether chat, images and tool calls are advertised locally.
 */
export function supportsWorkspace(details) {
  return Boolean(local(details) && Array.isArray(details.capabilities)
    && ['completion', 'vision', 'tools'].every(c => details.capabilities.includes(c)))
}
