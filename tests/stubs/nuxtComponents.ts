import { defineComponent, h } from 'vue'

/** Адреси, на які перейшли посилання-заглушки, — замість справжнього роутера. */
export const navigations: unknown[] = []

/**
 * Достатній для DOM-тестів контракт NuxtLink.
 *
 * Навігація — власний обробник кореня, як у RouterLink: @click, що падає на
 * посилання згори, Vue ставить у чергу ПІСЛЯ нього. Заглушка без навігації
 * ховала саме цю помилку: недоступна кнопка-посилання спершу переходила, а
 * вже потім гасила клік.
 */
export const NuxtLink = defineComponent({
  name: 'NuxtLinkStub',
  props: {
    to: { type: [String, Object], required: true },
  },
  setup(props, { slots }) {
    function navigate(event: MouseEvent) {
      // Ті самі винятки, що в guardEvent vue-router.
      if (event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return
      if (event.defaultPrevented || event.button !== 0) return
      event.preventDefault()
      navigations.push(props.to)
    }
    return () =>
      h('a', { href: typeof props.to === 'string' ? props.to : '#', onClick: navigate }, slots.default?.())
  },
})
