export type NavStatus = 'stable' | 'beta' | 'wip'

export interface NavLink {
  title: string
  to: string
  status?: NavStatus
  /**
   * Позначка «нове» в сайдбарі й каталозі головної — для компонентів
   * останнього циклу. Знімайте з наступним циклом: позначка, що висить
   * вічно, перестає щось означати.
   */
  fresh?: boolean
  /**
   * Слова, якими сторінку шукають, хоч у її тексті їх може не бути. Назви
   * компонентів англійські, а питають «тултип», «модалка», «чекбокс».
   */
  aliases?: string
}

export interface NavGroup {
  title: string
  items: NavLink[]
}

/**
 * Сайдбар документації — руками, а не з дерева файлів.
 *
 * queryCollectionNavigation побудував би меню з каталогів, але тоді порядок
 * і групування диктувала б файлова структура. Тут Button має стояти в групі
 * «Дії» поруч із Menu, хоча лежить в одному каталозі з Table і Modal.
 *
 * Розбіжність між цим файлом і вмістом content/ ловить `bun run check:docs`
 * — в ОБИДВА боки: і забуте посилання, і посилання в нікуди.
 */
export const docsNav: NavGroup[] = [
  {
    title: 'Початок',
    items: [
      { title: 'Вступ', to: '/docs', aliases: 'початок огляд' },
      { title: 'Як перенести компонент', to: '/docs/copy-guide', aliases: 'встановлення копіювання скопіювати nuxt vite tailwind v3' },
      { title: 'Для AI-агентів', to: '/docs/agents', aliases: 'ai llm claude реєстр registry' },
      { title: 'Roadmap', to: '/docs/roadmap', aliases: 'плани зміни версії changelog' },
    ],
  },
  {
    title: 'Основи',
    items: [
      { title: 'Токени', to: '/docs/foundations/tokens', aliases: 'кольори палітра змінні css радіус тінь tokens' },
      { title: 'Темна тема', to: '/docs/foundations/dark-mode', aliases: 'тема dark mode світла' },
      { title: 'Контракт доступності', to: '/docs/foundations/a11y', aliases: 'скрінрідер клавіатура aria accessibility' },
      { title: 'Мобільні пристрої', to: '/docs/foundations/mobile', aliases: 'телефон адаптивність дотик ios android' },
    ],
  },
  {
    title: 'Дії',
    items: [
      { title: 'Button', to: '/docs/components/button', aliases: 'кнопка' },
      { title: 'ButtonGroup', to: '/docs/components/button-group', aliases: 'група кнопок' },
      { title: 'SplitButton', to: '/docs/components/split-button', aliases: 'кнопка з меню' },
      { title: 'Menu', to: '/docs/components/menu', aliases: 'дропдаун випадне меню dropdown' },
      { title: 'Chip', to: '/docs/components/chip', aliases: 'чіп мітка тег бейдж фільтр' },
      { title: 'ActionBar', to: '/docs/components/action-bar', aliases: 'панель масових дій bulk' },
      { title: 'SwipeActions', to: '/docs/components/swipe-actions', aliases: 'свайп дії рядка' },
    ],
  },
  {
    title: 'Форми',
    items: [
      { title: 'FormField', to: '/docs/components/form-field', aliases: 'поле форми підпис помилка label' },
      { title: 'Input', to: '/docs/components/input', aliases: 'поле вводу інпут текстове пароль' },
      { title: 'Textarea', to: '/docs/components/textarea', aliases: 'багаторядкове поле текстова область' },
      { title: 'NumberInput', to: '/docs/components/number-input', aliases: 'числове поле число кількість лічильник' },
      { title: 'InputOtp', to: '/docs/components/input-otp', aliases: 'код підтвердження пін смс pin' },
      { title: 'Select', to: '/docs/components/select', aliases: 'випадний випадаючий список селект' },
      { title: 'MultiSelect', to: '/docs/components/multi-select', aliases: 'мультиселект вибір кількох значень' },
      { title: 'Combobox', to: '/docs/components/combobox', aliases: 'автодоповнення автокомпліт autocomplete пошук у списку' },
      { title: 'TagInput', to: '/docs/components/tag-input', aliases: 'теги мітки' },
      { title: 'Checkbox', to: '/docs/components/checkbox', aliases: 'чекбокс прапорець галочка' },
      { title: 'RadioGroup', to: '/docs/components/radio-group', aliases: 'радіо радіокнопки' },
      { title: 'Switch', to: '/docs/components/switch', aliases: 'перемикач тумблер' },
      { title: 'ToggleGroup', to: '/docs/components/toggle-group', aliases: 'сегментований перемикач сегменти segmented' },
      { title: 'Slider', to: '/docs/components/slider', aliases: 'слайдер повзунок range' },
      { title: 'Rating', to: '/docs/components/rating', aliases: 'рейтинг оцінка зірки' },
      { title: 'DatePicker', to: '/docs/components/date-picker', aliases: 'дата вибір дати' },
      { title: 'Calendar', to: '/docs/components/calendar', aliases: 'календар місяць' },
      { title: 'DateRangePicker', to: '/docs/components/date-range-picker', aliases: 'період діапазон дат' },
      { title: 'FileUpload', to: '/docs/components/file-upload', aliases: 'файл завантаження файлів upload dropzone' },
      { title: 'InlineEdit', to: '/docs/components/inline-edit', aliases: 'редагування на місці' },
    ],
  },
  {
    title: 'Оверлеї',
    items: [
      { title: 'Modal', to: '/docs/components/modal', aliases: 'модалка модальне вікно діалог попап dialog' },
      { title: 'Drawer', to: '/docs/components/drawer', aliases: 'шухляда бічна панель аркуш bottom sheet' },
      { title: 'ConfirmDialog', to: '/docs/components/confirm-dialog', aliases: 'підтвердження дії видалення confirm' },
      { title: 'Popover', to: '/docs/components/popover', aliases: 'поповер спливна панель' },
      { title: 'HoverCard', to: '/docs/components/hover-card', aliases: 'картка при наведенні' },
      { title: 'Tooltip', to: '/docs/components/tooltip', aliases: 'тултип підказка' },
      { title: 'ContextMenu', to: '/docs/components/context-menu', aliases: 'контекстне меню правий клік' },
      { title: 'CommandPalette', to: '/docs/components/command-palette', aliases: 'палітра команд швидкий пошук' },
      { title: 'Lightbox', to: '/docs/components/lightbox', aliases: 'лайтбокс галерея перегляд фото зображення' },
      { title: 'Toast', to: '/docs/components/toast', aliases: 'тост сповіщення повідомлення нотифікація snackbar' },
    ],
  },
  {
    title: 'Дані',
    items: [
      { title: 'Table', to: '/docs/components/table', aliases: 'таблиця datagrid' },
      { title: 'TreeTable', to: '/docs/components/tree-table', aliases: 'таблиця дерево ієрархія' },
      { title: 'Tree', to: '/docs/components/tree', aliases: 'дерево ієрархія каталог' },
      { title: 'VirtualList', to: '/docs/components/virtual-list', aliases: 'віртуальний довгий список віртуалізація' },
      { title: 'SortableList', to: '/docs/components/sortable-list', fresh: true, aliases: 'перетягування порядок drag drop' },
      { title: 'Pagination', to: '/docs/components/pagination', aliases: 'пагінація сторінки' },
      { title: 'DescriptionList', to: '/docs/components/description-list', aliases: 'властивості характеристики деталі' },
      { title: 'StatCard', to: '/docs/components/stat-card', aliases: 'показник метрика статистика kpi' },
      { title: 'Sparkline', to: '/docs/components/sparkline', aliases: 'графік тренд діаграма' },
      { title: 'Timeline', to: '/docs/components/timeline', aliases: 'стрічка подій історія хронологія' },
      { title: 'Avatar', to: '/docs/components/avatar', aliases: 'аватар фото користувача' },
      { title: 'AvatarGroup', to: '/docs/components/avatar-group', aliases: 'група аватарів команда' },
    ],
  },
  {
    title: 'Чат',
    items: [
      { title: 'PromptInput', to: '/docs/components/prompt-input', fresh: true, aliases: 'поле чату запит промпт' },
      { title: 'ChatLog', to: '/docs/components/chat-log', fresh: true, aliases: 'чат стрічка повідомлень' },
      { title: 'ChatMessage', to: '/docs/components/chat-message', fresh: true, aliases: 'чат повідомлення бульбашка' },
    ],
  },
  {
    title: 'Структура',
    items: [
      { title: 'PageHeader', to: '/docs/components/page-header', aliases: 'шапка заголовок сторінки' },
      { title: 'NavigationMenu', to: '/docs/components/navigation-menu', aliases: 'навігація мегаменю' },
      { title: 'Sidebar', to: '/docs/components/sidebar', aliases: 'сайдбар бічне меню' },
      { title: 'Breadcrumb', to: '/docs/components/breadcrumb', aliases: 'хлібні крихти' },
      { title: 'Tabs', to: '/docs/components/tabs', aliases: 'таби вкладки' },
      { title: 'Stepper', to: '/docs/components/stepper', aliases: 'степер кроки майстер wizard' },
      { title: 'Card', to: '/docs/components/card', aliases: 'картка' },
      { title: 'Accordion', to: '/docs/components/accordion', aliases: 'акордеон гармошка faq' },
      { title: 'Expand', to: '/docs/components/expand', aliases: 'розгорнути згорнути показати більше' },
      { title: 'ScrollArea', to: '/docs/components/scroll-area', aliases: 'прокрутка скрол' },
      { title: 'ResizablePanels', to: '/docs/components/resizable-panels', aliases: 'панелі розділювач splitter' },
      { title: 'Carousel', to: '/docs/components/carousel', aliases: 'карусель слайдер зображень' },
      { title: 'SwipeStack', to: '/docs/components/swipe-stack', aliases: 'стек екранів свайп назад' },
    ],
  },
  {
    title: 'Стани',
    items: [
      { title: 'Alert', to: '/docs/components/alert', aliases: 'попередження банер помилка' },
      { title: 'EmptyState', to: '/docs/components/empty-state', aliases: 'порожній стан немає даних' },
      { title: 'Skeleton', to: '/docs/components/skeleton', aliases: 'скелетон заглушка завантаження' },
      { title: 'Spinner', to: '/docs/components/spinner', aliases: 'спінер завантаження loader' },
      { title: 'Progress', to: '/docs/components/progress', aliases: 'прогрес смуга' },
      { title: 'ProgressRing', to: '/docs/components/progress-ring', aliases: 'кільце прогресу' },
    ],
  },
  {
    title: 'Дрібниці',
    items: [
      { title: 'Indicator', to: '/docs/components/indicator', aliases: 'бейдж лічильник крапка badge' },
      { title: 'Kbd', to: '/docs/components/kbd', aliases: 'клавіша хоткей' },
      { title: 'Separator', to: '/docs/components/separator', aliases: 'розділювач лінія divider' },
      { title: 'CopyButton', to: '/docs/components/copy-button', aliases: 'копіювати буфер обміну clipboard' },
    ],
  },
  {
    title: 'Контент',
    items: [
      { title: 'Prose', to: '/docs/components/prose', aliases: 'типографіка стаття html' },
      { title: 'RichTextEditor', to: '/docs/components/rich-text-editor', aliases: 'редактор тексту wysiwyg' },
    ],
  },
  {
    title: 'Патерни',
    items: [
      { title: 'Оверлеї та фокус', to: '/docs/patterns/overlays', aliases: 'z-index пастка фокуса escape шари' },
    ],
  },
]
