// script.js - Minimal static UI for Arc Raiders items
// Expects:
// - ./items/index.json  => an array of filenames (["aphelion.json", ...])
// - ./items/<filename>.json  => the item JSON files
// - ./images/<slug>.png or .jpg for images (slug is filename without .json)
//
// If you don't have items/index.json yet, run node generate-index.js in this repo root (or generate it by script).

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

// utility
function prettyName(slug){
  return slug.replace(/_/g,' ').replace(/(?:^|\s)\S/g, s => s.toUpperCase())
}

async function loadIndex(){
  try {
    const res = await fetch(ITEMS_INDEX)
    if (!res.ok) throw new Error(`Failed to load ${ITEMS_INDEX} (${res.status})`)
    const list = await res.json()
    return list.filter(f => f && f.endsWith('.json'))
  } catch (e) {
    // If items/index.json missing, show instructions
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
    // sort by name if present, otherwise slug
    items.sort((a,b) => {
      const na = (a.data && a.data.name) ? a.data.name : a.slug
      const nb = (b.data && b.data.name) ? b.data.name : b.slug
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
  img.alt = item.data && item.data.name ? item.data.name : prettyName(item.slug)
  // try image best-effort
  determineImageSrc(item).then(src => {
    img.src = src
  })
  thumb.appendChild(img)

  const body = document.createElement('div'); body.className = 'card-body'
  const title = document.createElement('h3'); title.className = 'card-title'
  title.textContent = item.data && item.data.name ? item.data.name : prettyName(item.slug)
  const desc = document.createElement('p'); desc.className = 'card-desc'
  const short = (item.data && (item.data.description || item.data.summary)) ? (item.data.description || item.data.summary) : ''
  desc.textContent = short.length > 120 ? short.slice(0,120) + '…' : short

  body.appendChild(title)
  body.appendChild(desc)

  card.appendChild(thumb)
  card.appendChild(body)
  return card
}

async function determineImageSrc(item){
  // 1) try images/<slug>.png
  const tryPaths = [
    `${IMAGES_DIR}${item.slug}.png`,
    `${IMAGES_DIR}${item.slug}.jpg`,
    `${IMAGES_DIR}${item.slug}.jpeg`
  ]
  // some item files include an "image" property
  if (item.data && item.data.image){
    tryPaths.unshift(item.data.image)
  }
  for (const p of tryPaths){
    try {
      const r = await fetch(p, { method: 'HEAD' })
      if (r.ok) return p
    } catch(e) {
      // continue
    }
  }
  // fallback placeholder via data URI (small)
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='320' height='200'><rect fill='#0b1220' width='100%' height='100%'/><text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' fill='#6b93a5' font-family='Arial' font-size='16'>No Image</text></svg>`)
}

function openModal(item){
  // Build modal content with common fields
  modalBody.innerHTML = ''
  const title = document.createElement('h2')
  title.textContent = item.data && item.data.name ? item.data.name : prettyName(item.slug)
  modalBody.appendChild(title)

  const grid = document.createElement('div'); grid.className = 'modal-grid'

  // left: image
  const left = document.createElement('div')
  left.className = 'modal-thumb'
  const img = document.createElement('img')
  img.alt = title.textContent
  determineImageSrc(item).then(src => img.src = src)
  left.appendChild(img)
  grid.appendChild(left)

  // right: details
  const right = document.createElement('div')

  // description
  if (item.data && (item.data.description || item.data.summary)){
    const desc = document.createElement('div'); desc.className='section'
    desc.innerHTML = `<div class="meta">${escapeHtml(item.data.description || item.data.summary)}</div>`
    right.appendChild(desc)
  }

  // vendorPrice
  if (item.data && item.data.vendorPrice){
    const s = document.createElement('div'); s.className='section'
    s.innerHTML = `<div class="kv"><strong>Vendor Price</strong><span>${escapeHtml(String(item.data.vendorPrice))}</span></div>`
    right.appendChild(s)
  }

  // crafting / blueprint / recipe (common names vary)
  const crafting = item.data && (item.data.blueprint || item.data.crafting || item.data.recipe || item.data.craft)
  if (crafting){
    const s = document.createElement('div'); s.className='section'
    s.innerHTML = `<div class="kv"><strong>Crafting / Blueprint</strong><span>${escapeHtml(JSON.stringify(crafting, null, 2))}</span></div>`
    right.appendChild(s)
  }

  // materials (if a common 'materials' field exists)
  if (item.data && item.data.materials && Array.isArray(item.data.materials) && item.data.materials.length){
    const s = document.createElement('div'); s.className='section'
    s.innerHTML = `<div style="margin-bottom:6px"><strong>Materials</strong></div>`
    const list = document.createElement('ul')
    for (const m of item.data.materials){
      const li = document.createElement('li')
      if (typeof m === 'string') li.textContent = m
      else if (m.name) li.textContent = `${m.name} x${m.qty || m.amount || 1}`
      else li.textContent = JSON.stringify(m)
      list.appendChild(li)
    }
    s.appendChild(list)
    right.appendChild(s)
  }

  // recycle outputs
  if (item.data && item.data.recycle){
    const s = document.createElement('div'); s.className='section'
    s.innerHTML = `<div class="kv"><strong>Recycles Into</strong><span>${escapeHtml(JSON.stringify(item.data.recycle))}</span></div>`
    right.appendChild(s)
  }

  // sources / how to get it
  if (item.data && item.data.sources){
    const s = document.createElement('div'); s.className='section'
    s.innerHTML = `<div class="kv"><strong>Sources</strong></div>`
    const u = document.createElement('ul')
    for (const src of (Array.isArray(item.data.sources) ? item.data.sources : [item.data.sources])){
      const li = document.createElement('li'); li.textContent = typeof src === 'string' ? src : JSON.stringify(src)
      u.appendChild(li)
    }
    s.appendChild(u)
    right.appendChild(s)
  }

  // fallback: show vendor or other fields
  // raw JSON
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
    const name = (it.data && it.data.name) ? it.data.name.toLowerCase() : it.slug.toLowerCase()
    const desc = (it.data && (it.data.description || it.data.summary)) ? (it.data.description || it.data.summary).toString().toLowerCase() : ''
    const slug = it.slug.toLowerCase()
    return name.includes(q) || desc.includes(q) || slug.includes(q)
  })
  renderGrid(out)
})

function escapeHtml(s){
  if (typeof s !== 'string') s = String(s)
  return s.replace(/[&<>"']/g, (m) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]))
}

// startup
loadAllItems()