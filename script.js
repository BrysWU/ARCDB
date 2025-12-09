// script.js - Minimal static UI for Arc Raiders items
// Updated to properly handle localized names/descriptions, imageFilename fields,
// and to render structured fields (effects, materials, value) instead of dumping raw objects.
//
// Expectations:
// - ./items/index.json  => an array of filenames (["aphelion.json", ...])
// - ./items/<filename>.json  => the item JSON files (may contain localized objects for name/description)
// - ./images/<slug>.png or .jpg for fallback images (slug is filename without .json)
//
// This version avoids HEAD requests (CORS issues) and uses onerror fallbacks for images.
// It extracts english localized strings by default and gracefully falls back.

const ITEMS_INDEX = './items/index.json'
const ITEMS_DIR = './items/'
const IMAGES_DIR = './images/'

const infoEl = document.getElementById('info')
const gridEl = document.getElementById('grid')
const searchEl = document.getElementById('search')

// modal elements
const modal = document.getElementById('modal')
const modalBody = document.getElementById('modal-body')
const modalClose = document.getElementById('modal-close')
const modalBackdrop = document.getElementById('modal-backdrop')

let allItems = []

// ----- Utilities -----

// Try to extract a user-friendly string from a field which may be:
// - a plain string
// - a localized object { "en": "...", "de": "...", ... }
// - other shapes -> fallback to stringified minimal value
function getLocalizedString(field, preferred = 'en') {
  if (!field && field !== 0) return ''
  if (typeof field === 'string' || typeof field === 'number') return String(field)
  if (typeof field === 'object') {
    // Some items use { en: "...", value: "..." } or nested shapes
    if (field[preferred]) return String(field[preferred])
    if (field['en']) return String(field['en'])
    // If a "value" is present in nested object, prefer it
    if (field.value && (typeof field.value === 'string' || typeof field.value === 'number')) return String(field.value)
    // If object has keys mapping to localized strings, pick the first string-like entry
    for (const k of Object.keys(field)) {
      if (typeof field[k] === 'string') return field[k]
    }
    // fallback to JSON summary for small objects
    try {
      const s = JSON.stringify(field)
      return s.length > 200 ? s.slice(0, 200) + '…' : s
    } catch (e) {
      return String(field)
    }
  }
  return String(field)
}

// Pretty fallback name from slug
function prettyName(slug){
  return slug.replace(/_/g,' ').replace(/(?:^|\s)\S/g, s => s.toUpperCase())
}

// Given an <img> element and an array of candidate srcs, try them in order by setting src and listening for error
function loadImageWithFallback(imgEl, candidates) {
  if (!candidates || candidates.length === 0) {
    setPlaceholder(imgEl)
    return
  }
  let i = 0
  imgEl.onerror = function() {
    i++
    if (i < candidates.length) {
      imgEl.src = candidates[i]
    } else {
      setPlaceholder(imgEl)
    }
  }
  imgEl.src = candidates[0]
}

function setPlaceholder(imgEl) {
  imgEl.onerror = null
  imgEl.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='320' height='200'><rect fill='#0b1220' width='100%' height='100%'/><text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' fill='#6b93a5' font-family='Arial' font-size='16'>No Image</text></svg>`)
}

// Escape HTML for safe insertion into textContent or innerHTML snippets
function escapeHtml(s){
  if (typeof s !== 'string') s = String(s)
  return s.replace(/[&<>"']/g, (m) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]))
}

// ----- Loading / Rendering -----

async function loadIndex(){
  try {
    const res = await fetch(ITEMS_INDEX)
    if (!res.ok) throw new Error(`Failed to load ${ITEMS_INDEX} (${res.status})`)
    const list = await res.json()
    return list.filter(f => f && f.endsWith('.json'))
  } catch (e) {
    infoEl.textContent = `Could not load items/index.json. Run the generator (node generate-index.js) or create an index listing your item JSON files. Error: ${e.message}`
    throw e
  }
}

async function loadAllItems(){
  try {
    const index = await loadIndex()
    infoEl.textContent = `Loading ${index.length} items…`
    const fetches = index.map(async filename => {
      const url = ITEMS_DIR + filename
      try {
        const res = await fetch(url)
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = await res.json()
        const slug = filename.replace(/\.json$/, '')
        return { slug, filename, data }
      } catch (e) {
        return { slug: filename.replace(/\.json$/,''), filename, data: { _error: `Failed to load: ${e.message}` } }
      }
    })
    const items = await Promise.all(fetches)
    items.sort((a,b) => {
      const na = (a.data && getLocalizedString(a.data.name)) ? getLocalizedString(a.data.name) : a.slug
      const nb = (b.data && getLocalizedString(b.data.name)) ? getLocalizedString(b.data.name) : b.slug
      return String(na).localeCompare(String(nb))
    })
    allItems = items
    renderGrid(items)
    infoEl.textContent = `Showing ${items.length} items.`
  } catch (e) {
    console.error(e)
  }
}

function renderGrid(items){
  gridEl.innerHTML = ''
  for (const item of items){
    const el = renderCard(item)
    gridEl.appendChild(el)
  }
}

function renderCard(item){
  const card = document.createElement('div')
  card.className = 'card'
  card.tabIndex = 0
  card.addEventListener('click', () => openModal(item))
  card.addEventListener('keypress', (e) => { if (e.key === 'Enter') openModal(item) })

  const thumb = document.createElement('div'); thumb.className = 'thumb'
  const img = document.createElement('img')
  img.alt = getLocalizedString(item.data && item.data.name) || prettyName(item.slug)

  // Build image candidate list (prefer explicit imageFilename or image field, then local images)
  const candidates = []
  if (item.data) {
    // Some JSON use imageFilename, image, or imageUrl
    const imgField = item.data.imageFilename || item.data.image || item.data.imageUrl || item.data.image_url
    if (imgField) {
      // If it's an absolute URL, use it directly. If it's relative, try relative to images dir.
      if (typeof imgField === 'string') {
        if (/^https?:\/\//i.test(imgField)) candidates.push(imgField)
        else candidates.push(IMAGES_DIR + imgField)
      } else {
        // becomes localized or object — try localized string
        const v = getLocalizedString(imgField)
        if (v) {
          if (/^https?:\/\//i.test(v)) candidates.push(v)
          else candidates.push(IMAGES_DIR + v)
        }
      }
    }
  }
  // Local fallbacks
  candidates.push(`${IMAGES_DIR}${item.slug}.png`)
  candidates.push(`${IMAGES_DIR}${item.slug}.jpg`)
  candidates.push(`${IMAGES_DIR}${item.slug}.jpeg`)

  loadImageWithFallback(img, candidates)
  thumb.appendChild(img)

  const body = document.createElement('div'); body.className = 'card-body'
  const title = document.createElement('h3'); title.className = 'card-title'
  title.textContent = getLocalizedString(item.data && item.data.name) || prettyName(item.slug)
  const desc = document.createElement('p'); desc.className = 'card-desc'
  const short = getLocalizedString(item.data && (item.data.description || item.data.summary))
  desc.textContent = short.length > 140 ? short.slice(0,140) + '…' : short

  body.appendChild(title)
  body.appendChild(desc)

  card.appendChild(thumb)
  card.appendChild(body)
  return card
}

// ----- Modal rendering (structured) -----

function openModal(item){
  modalBody.innerHTML = ''
  const title = document.createElement('h2')
  title.textContent = getLocalizedString(item.data && item.data.name) || prettyName(item.slug)
  modalBody.appendChild(title)

  const grid = document.createElement('div'); grid.className = 'modal-grid'

  // left: image
  const left = document.createElement('div')
  left.className = 'modal-thumb'
  const img = document.createElement('img')
  img.alt = title.textContent

  const candidates = []
  if (item.data) {
    const imgField = item.data.imageFilename || item.data.image || item.data.imageUrl || item.data.image_url
    if (imgField) {
      const v = getLocalizedString(imgField)
      if (v) {
        if (/^https?:\/\//i.test(v)) candidates.push(v)
        else candidates.push(IMAGES_DIR + v)
      }
    }
  }
  candidates.push(`${IMAGES_DIR}${item.slug}.png`)
  candidates.push(`${IMAGES_DIR}${item.slug}.jpg`)
  candidates.push(`${IMAGES_DIR}${item.slug}.jpeg`)
  loadImageWithFallback(img, candidates)
  left.appendChild(img)
  grid.appendChild(left)

  // right: details
  const right = document.createElement('div')

  // description
  const description = getLocalizedString(item.data && (item.data.description || item.data.summary))
  if (description) {
    const desc = document.createElement('div'); desc.className='section'
    const p = document.createElement('div')
    p.className = 'meta'
    p.textContent = description
    desc.appendChild(p)
    right.appendChild(desc)
  }

  // metadata table (type, rarity, value, weight, stack)
  const metaKeys = []
  if (item.data && item.data.type) metaKeys.push({k:'Type', v:getLocalizedString(item.data.type)})
  if (item.data && item.data.rarity) metaKeys.push({k:'Rarity', v:getLocalizedString(item.data.rarity)})
  // some use 'value', others 'vendorPrice'
  const value = (item.data && (item.data.value || item.data.vendorPrice || item.data.vendor_price || item.data.price))
  if (value !== undefined) metaKeys.push({k:'Value', v: String(value)})
  if (item.data && item.data.weightKg !== undefined) metaKeys.push({k:'Weight (kg)', v:String(item.data.weightKg)})
  if (item.data && item.data.stackSize !== undefined) metaKeys.push({k:'Stack Size', v:String(item.data.stackSize)})

  if (metaKeys.length) {
    const s = document.createElement('div'); s.className='section'
    metaKeys.forEach(pair => {
      const row = document.createElement('div'); row.className='kv'
      const key = document.createElement('strong'); key.textContent = pair.k
      const val = document.createElement('span'); val.textContent = pair.v
      row.appendChild(key); row.appendChild(val)
      s.appendChild(row)
    })
    right.appendChild(s)
  }

  // effects (structured)
  if (item.data && item.data.effects && typeof item.data.effects === 'object') {
    const s = document.createElement('div'); s.className='section'
    const h = document.createElement('div'); h.style.marginBottom='6px'; h.innerHTML = '<strong>Effects</strong>'
    s.appendChild(h)
    const ul = document.createElement('ul')
    for (const [efKey, efVal] of Object.entries(item.data.effects)) {
      const li = document.createElement('li')
      // efVal may have localized names with "value" nested
      const name = getLocalizedString(efVal)
      // Try to extract numeric/string value if present
      let valStr = ''
      if (efVal && typeof efVal === 'object') {
        // common place is efVal.value
        if (efVal.value !== undefined && typeof efVal.value !== 'object') valStr = String(efVal.value)
        else {
          // sometimes value nested under the effect object like { "Trigger Radius": { "en": "...", "value":"8m" } }
          // try to find a key named value
          for (const k2 of Object.keys(efVal)) {
            if (k2.toLowerCase() === 'value' && typeof efVal[k2] !== 'object') {
              valStr = String(efVal[k2])
              break
            }
          }
        }
      }
      if (!name) {
        li.textContent = efKey + (valStr ? `: ${valStr}` : '')
      } else {
        li.textContent = name + (valStr ? `: ${valStr}` : '')
      }
      ul.appendChild(li)
    }
    s.appendChild(ul)
    right.appendChild(s)
  }

  // crafting / blueprint / recipe (handle common shapes)
  const crafting = item.data && (item.data.blueprint || item.data.crafting || item.data.recipe || item.data.craft)
  if (crafting) {
    const s = document.createElement('div'); s.className='section'
    const h = document.createElement('div'); h.style.marginBottom='6px'; h.innerHTML = '<strong>Crafting / Blueprint</strong>'
    s.appendChild(h)

    // If crafting is an object with materials/ingredients, render list
    if (crafting.materials || crafting.ingredients || crafting.items) {
      const listField = crafting.materials || crafting.ingredients || crafting.items
      const ul = document.createElement('ul')
      if (Array.isArray(listField)) {
        for (const m of listField) {
          const li = document.createElement('li')
          if (typeof m === 'string') li.textContent = m
          else if (m.name) li.textContent = `${getLocalizedString(m.name)} x${m.qty || m.amount || m.quantity || 1}`
          else li.textContent = JSON.stringify(m)
          ul.appendChild(li)
        }
      } else if (typeof listField === 'object') {
        for (const [k,v] of Object.entries(listField)) {
          const li = document.createElement('li')
          li.textContent = `${getLocalizedString(k)}: ${v}`
          ul.appendChild(li)
        }
      }
      s.appendChild(ul)
    } else if (Array.isArray(crafting)) {
      const ul = document.createElement('ul')
      crafting.forEach(x => {
        const li = document.createElement('li')
        li.textContent = (typeof x === 'string') ? x : JSON.stringify(x)
        ul.appendChild(li)
      })
      s.appendChild(ul)
    } else {
      // fallback: pretty-print the crafting object
      const pre = document.createElement('pre'); pre.className = 'rawjson'
      pre.textContent = JSON.stringify(crafting, null, 2)
      s.appendChild(pre)
    }
    right.appendChild(s)
  }

  // materials top-level (common for many dataset entries)
  if (item.data && item.data.materials && Array.isArray(item.data.materials) && item.data.materials.length) {
    const s = document.createElement('div'); s.className='section'
    const h = document.createElement('div'); h.style.marginBottom='6px'; h.innerHTML = '<strong>Materials</strong>'
    s.appendChild(h)
    const ul = document.createElement('ul')
    for (const m of item.data.materials) {
      const li = document.createElement('li')
      if (typeof m === 'string') li.textContent = m
      else if (m.name) li.textContent = `${getLocalizedString(m.name)} x${m.qty || m.amount || m.quantity || 1}`
      else li.textContent = JSON.stringify(m)
      ul.appendChild(li)
    }
    s.appendChild(ul)
    right.appendChild(s)
  }

  // recycle outputs
  if (item.data && item.data.recycle) {
    const s = document.createElement('div'); s.className='section'
    const h = document.createElement('div'); h.style.marginBottom='6px'; h.innerHTML = '<strong>Recycles Into</strong>'
    s.appendChild(h)
    const ul = document.createElement('ul')
    const rec = item.data.recycle
    if (Array.isArray(rec)) {
      rec.forEach(r => {
        const li = document.createElement('li')
        if (typeof r === 'string') li.textContent = r
        else li.textContent = JSON.stringify(r)
        ul.appendChild(li)
      })
    } else if (typeof rec === 'object') {
      for (const [k,v] of Object.entries(rec)) {
        const li = document.createElement('li'); li.textContent = `${k}: ${v}`
        ul.appendChild(li)
      }
    } else {
      const li = document.createElement('li'); li.textContent = String(rec)
      ul.appendChild(li)
    }
    s.appendChild(ul)
    right.appendChild(s)
  }

  // sources / how to get it
  if (item.data && item.data.sources) {
    const s = document.createElement('div'); s.className='section'
    const h = document.createElement('div'); h.style.marginBottom='6px'; h.innerHTML = '<strong>Sources</strong>'
    s.appendChild(h)
    const u = document.createElement('ul')
    const arr = Array.isArray(item.data.sources) ? item.data.sources : [item.data.sources]
    for (const src of arr) {
      const li = document.createElement('li')
      if (typeof src === 'string') li.textContent = src
      else if (src.name) li.textContent = getLocalizedString(src.name)
      else li.textContent = JSON.stringify(src)
      u.appendChild(li)
    }
    s.appendChild(u)
    right.appendChild(s)
  }

  // raw JSON toggle (always show at bottom for debugging)
  const raw = document.createElement('div'); raw.className = 'section'
  const pre = document.createElement('pre'); pre.className = 'rawjson'
  pre.textContent = JSON.stringify(item.data, null, 2)
  raw.appendChild(pre)
  right.appendChild(raw)

  grid.appendChild(right)
  modalBody.appendChild(grid)

  // show
  modal.classList.remove('hidden')
  document.body.style.overflow = 'hidden'
}

function closeModal(){
  modal.classList.add('hidden')
  document.body.style.overflow = ''
}

modalClose.addEventListener('click', closeModal)
modalBackdrop.addEventListener('click', closeModal)
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal() })

// simple search
searchEl.addEventListener('input', (e) => {
  const q = (e.target.value || '').trim().toLowerCase()
  if (!q) {
    renderGrid(allItems)
    return
  }
  const out = allItems.filter(it => {
    const name = getLocalizedString(it.data && it.data.name) ? getLocalizedString(it.data && it.data.name).toLowerCase() : it.slug.toLowerCase()
    const desc = getLocalizedString(it.data && (it.data.description || it.data.summary)).toLowerCase()
    const slug = it.slug.toLowerCase()
    return name.includes(q) || desc.includes(q) || slug.includes(q)
  })
  renderGrid(out)
})

// startup
loadAllItems()