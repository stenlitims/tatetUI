import { computed, inject, provide, toValue, type ComputedRef, type InjectionKey, type MaybeRefOrGetter } from 'vue'
import { uiText } from '~/composables/useUiText'

/**
 * Усі підписи редактора.
 *
 * У вихідному проєкті це були 152 виклики `t()` у 12 файлах. Бібліотека
 * i18n не має і мати не повинна — але й зашивати рядки в дюжину
 * під-компонентів не можна, бо перекрити їх стало б неможливо.
 */
export interface RteLabels {
  /** Назва панелі інструментів і шторки на телефоні. */
  formatting: string
  more: string
  undo: string
  redo: string

  blockStyle: string
  paragraph: string
  heading: string
  lead: string
  small: string
  caption: string
  muted: string

  bold: string
  italic: string
  underline: string
  strike: string
  code: string
  superscript: string
  subscript: string
  clearFormatting: string

  textColor: string
  highlight: string
  clearColor: string
  colorMuted: string
  colorAccent: string
  colorSuccess: string
  colorWarning: string
  colorDanger: string
  markerYellow: string
  markerGreen: string
  markerBlue: string
  markerPink: string
  markerOrange: string

  bulletList: string
  numberedList: string
  codeBlock: string
  horizontalRule: string

  blockquote: string
  quoteQuote: string
  quoteInfo: string
  quoteSuccess: string
  quoteWarning: string
  quoteDanger: string
  quoteShowIcon: string
  quoteRemove: string

  align: string
  alignLeft: string
  alignCenter: string
  alignRight: string
  alignJustify: string

  link: string
  linkUrl: string
  linkNewTab: string
  linkInvalid: string
  unlink: string

  image: string
  imageUrl: string
  imageAlt: string
  imageAltHint: string
  imageInvalid: string
  imageUpload: string
  imageUploading: string
  imageUploadError: string
  imageOnly: string
  imageByUrlOnly: string
  filesRejected: string

  table: string
  insertTable: string
  addRowBefore: string
  addRowAfter: string
  deleteRow: string
  addColumnBefore: string
  addColumnAfter: string
  deleteColumn: string
  toggleHeaderRow: string
  mergeOrSplit: string
  deleteTable: string

  insert: string
  save: string
  back: string
  close: string
}

/** Типово українською. Перекривати треба лише те, що змінюється. */
export const RTE_LABELS_UK: RteLabels = {
  formatting: 'Форматування',
  more: 'Ще',
  undo: 'Скасувати',
  redo: 'Повторити',

  blockStyle: 'Стиль абзацу',
  paragraph: 'Абзац',
  heading: 'Заголовок',
  lead: 'Вступний',
  small: 'Дрібний',
  caption: 'Підпис',
  muted: 'Приглушений',

  bold: 'Жирний',
  italic: 'Курсив',
  underline: 'Підкреслений',
  strike: 'Закреслений',
  code: 'Код',
  superscript: 'Верхній індекс',
  subscript: 'Нижній індекс',
  clearFormatting: 'Прибрати форматування',

  textColor: 'Колір тексту',
  highlight: 'Маркер',
  clearColor: 'Скинути колір',
  colorMuted: 'Приглушений',
  colorAccent: 'Акцентний',
  colorSuccess: 'Успіх',
  colorWarning: 'Попередження',
  colorDanger: 'Небезпека',
  markerYellow: 'Жовтий',
  markerGreen: 'Зелений',
  markerBlue: 'Блакитний',
  markerPink: 'Рожевий',
  markerOrange: 'Помаранчевий',

  bulletList: 'Маркований список',
  numberedList: 'Нумерований список',
  codeBlock: 'Блок коду',
  horizontalRule: 'Роздільник',

  blockquote: 'Цитата',
  quoteQuote: 'Звичайна',
  quoteInfo: 'Інформація',
  quoteSuccess: 'Успіх',
  quoteWarning: 'Попередження',
  quoteDanger: 'Небезпека',
  quoteShowIcon: 'Показувати іконку',
  quoteRemove: 'Прибрати цитату',

  align: 'Вирівнювання',
  alignLeft: 'По лівому краю',
  alignCenter: 'По центру',
  alignRight: 'По правому краю',
  alignJustify: 'По ширині',

  link: 'Посилання',
  linkUrl: 'Адреса',
  linkNewTab: 'Відкривати в новій вкладці',
  linkInvalid: 'Перевірте адресу. Підійдуть https://…, mailto:…, tel:…, /сторінка або #розділ',
  unlink: 'Прибрати посилання',

  image: 'Зображення',
  imageUrl: 'Адреса зображення',
  imageAlt: 'Опис зображення',
  imageAltHint: 'Його почує той, хто зображення не бачить',
  imageInvalid: 'Перевірте адресу. Підійдуть https://… або /файл',
  imageUpload: 'Завантажити файл',
  imageUploading: 'Завантаження зображення…',
  imageUploadError: 'Не вдалося завантажити зображення',
  imageOnly: 'Сюди можна додати лише зображення',
  imageByUrlOnly: 'Файл сюди не додати. Вставте зображення за адресою',
  filesRejected: 'Файли сюди не додаються',

  table: 'Таблиця',
  insertTable: 'Вставити таблицю',
  addRowBefore: 'Рядок вище',
  addRowAfter: 'Рядок нижче',
  deleteRow: 'Видалити рядок',
  addColumnBefore: 'Колонка ліворуч',
  addColumnAfter: 'Колонка праворуч',
  deleteColumn: 'Видалити колонку',
  toggleHeaderRow: 'Рядок заголовків',
  mergeOrSplit: "Об'єднати або розділити",
  deleteTable: 'Видалити таблицю',

  insert: 'Вставити',
  save: 'Зберегти',
  back: 'Назад',
  close: 'Закрити',
}

const RTE_LABELS: InjectionKey<ComputedRef<RteLabels>> = Symbol('rte-labels')

/*
 * Спершу перекладач застосунку, а поверх — проп labels. Перекладач бачить
 * лише текст, а «Скасувати» в застосунку буває і «відмінити останню дію», і
 * «закрити без змін», тож розвести їх може лише проп.
 */
const translated = () =>
  Object.fromEntries(Object.entries(RTE_LABELS_UK).map(([key, text]) => [key, uiText(text)])) as unknown as RteLabels

/**
 * Викликається РІВНО в UiRichTextEditor.
 *
 * provide/inject, а не props: між коренем і кнопкою є чисті слот-обгортки, і
 * через них довелося б прокидати проп, якого вони не читають. І не модульний
 * singleton, як useToast: два редактори на сторінці з різними підписами
 * перезаписали б один одного.
 *
 * computed, а не разовий spread: у проєкті з i18n зміна мови міняє об'єкт
 * у props, і підписи мають оновитись без перемонтування редактора —
 * інакше перемикання мови гасило б документ.
 */
export function provideRteLabels(
  source: MaybeRefOrGetter<Partial<RteLabels> | undefined>,
): ComputedRef<RteLabels> {
  const merged = computed<RteLabels>(() => ({ ...translated(), ...(toValue(source) ?? {}) }))
  provide(RTE_LABELS, merged)
  return merged
}

/**
 * Дефолт в inject — не страховка, а вимога переносності: під-компонент
 * має рендеритись і поза деревом редактора (тест, ізольований приклад),
 * інакше копіювати файли поштучно неможливо.
 */
export function useRteLabels(): ComputedRef<RteLabels> {
  return inject(
    RTE_LABELS,
    computed(translated),
  )
}
