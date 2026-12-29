---
title: RichTextEditor
description: Редактор форматованого тексту на TipTap. Єдиний компонент бібліотеки із зовнішніми залежностями.
component: UiRichTextEditor
dependsOn:
  - app/assets/css/ui-prose.css
  - app/components/ui/UiProse.vue
  - app/components/ui/UiButton.vue
  - app/components/ui/UiCheckbox.vue
  - app/components/ui/UiDrawer.vue
  - app/components/ui/UiInput.vue
  - app/components/ui/UiLoadingDots.vue
  - app/components/ui/UiMenu.vue
  - app/components/ui/UiPopover.vue
  - app/composables/useUiText.ts
  - app/utils/uiFieldStyles.ts
  - app/components/ui/rich-text-editor/RteActionList.vue
  - app/components/ui/rich-text-editor/RteColorPalette.vue
  - app/components/ui/rich-text-editor/RteImageForm.vue
  - app/components/ui/rich-text-editor/RteLinkForm.vue
  - app/components/ui/rich-text-editor/RteMenu.vue
  - app/components/ui/rich-text-editor/RtePopover.vue
  - app/components/ui/rich-text-editor/RteSheet.vue
  - app/components/ui/rich-text-editor/RteToolbar.vue
  - app/components/ui/rich-text-editor/actions.ts
  - app/components/ui/rich-text-editor/content.ts
  - app/components/ui/rich-text-editor/extensions.ts
  - app/components/ui/rich-text-editor/href.ts
  - app/components/ui/rich-text-editor/labels.ts
  - app/components/ui/rich-text-editor/palette.ts
  - app/components/ui/rich-text-editor/uploads.ts
  - app/components/ui/rich-text-editor/shared/RteBar.vue
  - app/components/ui/rich-text-editor/shared/RteIcon.vue
  - app/components/ui/rich-text-editor/shared/RteIconBtn.vue
  - app/components/ui/rich-text-editor/shared/icons.ts
  - app/components/ui/rich-text-editor/shared/returnToText.ts
emitDescriptions:
  update:modelValue: Новий HTML після правки людини. Завантаження документа й перемикання `disabled` чи `readonly` події не шлють.
  focus: Курсор став у текст.
  blur: Курсор пішов із тексту — деінде на сторінку або у форму посилання.
status: stable
order: 20
---

Це **єдиний виняток** із правила «бібліотека без зовнішніх залежностей».
ProseMirror переписати неможливо, а редактор без нього — не редактор.

## Приклад

::component-preview{name="rich-text-editor-basic" stage="min-h-96" bare}
::

## Залежності

Скопіювавши компонент, поставте:

```bash
bun add @tiptap/core@3.30.2 @tiptap/pm@3.30.2 @tiptap/vue-3@3.30.2 @tiptap/starter-kit@3.30.2 @tiptap/extensions@3.30.2 @tiptap/extension-highlight@3.30.2 @tiptap/extension-image@3.30.2 @tiptap/extension-subscript@3.30.2 @tiptap/extension-superscript@3.30.2 @tiptap/extension-table@3.30.2 @tiptap/extension-text-align@3.30.2 @tiptap/extension-text-style@3.30.2 @tiptap/extension-typography@3.30.2
```

**Версії точні, і це не педантизм.** `@tiptap/vue-3` пінує `@tiptap/core` та
`@tiptap/pm` точно, а решта сімейства залежить одне від одного через карет.
Варто зафіксувати лише частину — і решта поїде вперед: у нас `extension-list`
підтягнувся на 3.30.2, поки закріплений `core` лишався на 3.27.3, і імпорт
упав на відсутньому експорті. Додайте ще й `overrides`:

```json
{ "overrides": { "@tiptap/core": "3.30.2", "@tiptap/pm": "3.30.2" } }
```

Дві копії ProseMirror у графі — найгірший зі сценаріїв: помилки не буде
взагалі, просто всі команди мовчки перестануть працювати, бо схеми
походитимуть з різних інстансів. Перевірка одним рядком — має бути `1`:

```bash
find node_modules -type d -name prosemirror-model | wc -l
```

Чого в списку **немає** і чому: `extension-link`, `-underline`,
`-horizontal-rule`, `-blockquote` уже всередині `starter-kit`; `-placeholder`
— у `@tiptap/extensions`; `-color` — у `-text-style`; `-table-row`,
`-table-cell`, `-table-header` — у `-table`. Поставити їх окремо означає
покласти в граф другу копію того самого розширення.

## Режими

| Інструменти | `simple` | `full` |
|---|---|---|
| Заголовки, жирний, курсив, підкреслений, закреслений, код | так | так |
| Списки, цитата, блок коду, роздільник, посилання | так | так |
| Скасування, повторення, прибирання форматування | так | так |
| Стилі абзацу: вступний, дрібний, приглушений, підпис | — | так |
| Типи цитат та їхня іконка | — | так |
| Колір тексту, маркер, верхній і нижній індекс, вирівнювання | — | так |
| Зображення й таблиці | — | так |

Режим обмежує лише те, що можна **додати**: кнопками, клавішами чи вставкою з
буфера. Документ із таблицею, відкритий у `simple`, її не втрачає.

## Завантаження зображень

`uploadImage` отримує файл і повертає його адресу. Функція вмикає кнопку вибору
файлу, вставку з буфера й перетягування; кілька файлів стають у тому порядку, у
якому їх обрали.

::component-preview{name="rich-text-editor-upload" stage="min-h-72" bare}
::

Поки файл вантажиться, його місце видно в тексті, але в `modelValue` нічого
тимчасового немає — документ можна зберегти будь-якої миті. Якщо функція
відхилить проміс, під текстом з'явиться повідомлення.

Без `uploadImage` зображення додають за адресою. Кинутий файл тоді не стає
base64, який роздуває кожне збереження: редактор пояснює, що файлів тут не
приймає.

## Значення ззовні

- Інший запис у `modelValue` показується цілим, а «Скасувати» починається
  заново: дістатися з нього до правок попереднього не можна.
- Зміна, яка прийшла під час роботи (відповідь сервера, автозбереження), не
  зсуває курсор. Відлуння власного значення не чіпає нічого.
- `maxChars` рахує символи тексту без розмітки. Друк понад ліміт не
  відбувається, зі вставленого лишається те, що вміщується. Довший текст із
  бази не обрізається — його можна лише скорочувати.

## Санітизація на сервері

HTML редактора — ввід користувача: запит можна надіслати й повз редактор. Перш
ніж показувати його через [`UiProse`](/docs/components/prose), пропустіть через
санітайзер **на сервері**. Редактор створює лише це:

| Теги | Атрибути |
|---|---|
| `p` | `class` `style` |
| `h1` `h2` `h3` `h4` `h5` `h6` | `style` |
| `strong` `em` `u` `s` `sub` `sup` `br` `hr` `pre` `ul` `li` `table` `tbody` `tr` | |
| `span` `mark` | `style` |
| `a` | `href` `target` `rel` `title` |
| `img` | `src` `alt` `title` `width` `height` |
| `blockquote` | `data-blockquote-type` `data-show-icon` |
| `ol` | `start` `type` |
| `code` | `class` |
| `th` `td` | `colspan` `rowspan` `style` |

- **Класи:** `typography-lead`, `typography-small`, `typography-muted`,
  `typography-caption`, а в `code` — `language-*`.
- **Властивості `style`:** `text-align`, `color`, `background-color`.
- **Схеми адрес:** `http`, `https`, `mailto`, `tel` і відносні шляхи; у `img` —
  `http`, `https` і відносні.

Колір тексту зберігається токеном, `color: var(--danger)`, щоб читатися в обох
темах. Перевірте, що санітайзер пропускає `var(--…)`, а на публічній сторінці є
`tokens.css`.

## Клавіші

На Mac замість Ctrl — ⌘.

| Дія | Клавіші |
|---|---|
| Жирний, курсив, підкреслений | Ctrl+B, Ctrl+I, Ctrl+U |
| Закреслений, код | Ctrl+Shift+S, Ctrl+E |
| Посилання | Ctrl+K |
| Абзац, заголовки 1–4 | Ctrl+Alt+0, Ctrl+Alt+1…4 |
| Нумерований і маркований список | Ctrl+Shift+7, Ctrl+Shift+8 |
| Цитата, блок коду | Ctrl+Shift+B, Ctrl+Alt+C |
| Верхній індекс, нижній індекс, маркер | Ctrl+крапка, Ctrl+кома, Ctrl+Shift+H |
| Вирівняти ліворуч, по центру, праворуч, по ширині | Ctrl+Shift+L, E, R, J |
| Новий рядок у тому ж абзаці | Shift+Enter |
| Рівень списку, сусідня комірка таблиці | Tab, Shift+Tab |
| Скасувати, повторити | Ctrl+Z, Ctrl+Shift+Z |
| Перейти на панель інструментів | Alt+F10, далі стрілки |

Під час друку `## ` стає заголовком, `- ` і `1. ` — списком, `> ` — цитатою,
`---` — роздільником, а повна адреса `https://…` — посиланням.

## API

::component-api
::

## Коли використовувати

Для вмісту, який пишуть люди й читають люди: стаття, опис, довгий коментар.

## Коли НЕ використовувати

Для короткого тексту без форматування беріть `UiTextarea`. Редактор важить
близько 170 КБ gzip без самого Vue, з них близько 140 КБ — TipTap і ProseMirror.

Не використовуйте як редактор коду. Тут немає ні підсвітки синтаксису, ні
відступів — для цього потрібен інший інструмент.

## Доступність

Поле — `role="textbox"` із `aria-multiline` і назвою з `ariaLabel`. Панель —
`role="toolbar"` з однією зупинкою Tab: далі стрілки, Home і End. Після вибору
в меню чи формі фокус повертається в текст, а виділення видно й тоді, коли
фокус у формі.

Escape закриває спершу відкрите меню чи форму, і лише наступний — модалку, у
якій стоїть редактор.

На телефоні в ряду — «Скасувати», «Жирний», «Курсив», список, посилання й «Ще»:
у шторці за ним є все, що на десктопі, з цілями дотику 45px. У вузькому
контейнері (модалка на малому екрані) список і посилання поступаються місцем і
лишаються лише у шторці.

`readonly` вимикає всі зміни, але текст можна виділяти, копіювати й гортати з
клавіатури, а посилання працюють. `disabled` вимикає і їх.

## Чому немає ClientOnly

Перевірено, а не припущено: `useEditor` створює інстанс усередині
`onMounted`, а `EditorContent` на сервері рендерить порожній `<div>`. Тобто
надісланий HTML і перший клієнтський рендер збігаються, і гідрація чиста.

Обгортка в `ClientOnly` була б не лише зайвою, а й шкідливою: це специфіка
Nuxt, а бібліотеку копіюють і у Vite-проєкти.

## Зв'язок із UiProse

Корінь ProseMirror несе клас `ui-prose` — **той самий**, що й `UiProse`. Це і
є контракт WYSIWYG: якби оформлення жило у scoped-стилях редактора,
публічній сторінці довелося б мати власну копію, і копії розійшлися б за
перший тиждень.

Тому `ui-prose.css` — обов'язкова залежність, а не рекомендація.
