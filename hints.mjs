export function hint(label, detail) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'instructionHint'
  button.textContent = label
  button.setAttribute('aria-description', detail)
  return button.outerHTML
}

const bubble = document.createElement('span')
bubble.id = 'instructionDetail'
bubble.setAttribute('role', 'tooltip')

function closeHint() {
  bubble.previousElementSibling?.removeAttribute('aria-describedby')
  bubble.remove()
}

function positionHint() {
  if (!bubble.isConnected) return
  const rect = bubble.previousElementSibling.getBoundingClientRect()
  if (rect.bottom < 0 || rect.top > innerHeight) return closeHint()
  const centered = rect.left + (rect.width - bubble.offsetWidth) / 2
  const right = document.documentElement.clientWidth - bubble.offsetWidth - 12
  const above = rect.top - bubble.offsetHeight
  bubble.style.left = Math.max(12, Math.min(centered, right)) + 'px'
  bubble.style.top = (above >= 8 ? Math.ceil(above) : Math.floor(rect.bottom)) + 'px'
}

function openHint(button) {
  closeHint()
  bubble.textContent = button.getAttribute('aria-description')
  button.after(bubble)
  button.setAttribute('aria-describedby', bubble.id)
  positionHint()
}

document.addEventListener('pointerover', (e) => {
  if (e.pointerType === 'mouse' && e.target.matches('.instructionHint')) openHint(e.target)
})
document.addEventListener('pointerout', (e) => {
  const button = bubble.previousElementSibling
  if (!button || e.pointerType !== 'mouse' || button.matches(':focus-visible')) return
  if (e.relatedTarget !== button && e.relatedTarget !== bubble) closeHint()
})
document.addEventListener('focusin', (e) => {
  if (e.target.matches('.instructionHint:focus-visible')) openHint(e.target)
})
document.addEventListener('focusout', (e) => {
  if (e.target === bubble.previousElementSibling) closeHint()
})
document.addEventListener('click', (e) => {
  if (e.target === bubble) return
  if (!e.target.matches('.instructionHint')) return closeHint()
  if (e.target === bubble.previousElementSibling && e.pointerType !== 'mouse') closeHint()
  else openHint(e.target)
})
document.addEventListener(
  'keydown',
  (e) => {
    if (e.key !== 'Escape' || !bubble.isConnected) return
    e.preventDefault()
    e.stopImmediatePropagation()
    closeHint()
  },
  true,
)
document.addEventListener('scroll', positionHint, true)
window.addEventListener('resize', positionHint)
