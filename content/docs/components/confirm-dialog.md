---
title: ConfirmDialog
description: Імперативні діалоги — confirm, alert і prompt через await.
component: UiConfirmDialog
dependsOn:
  - app/composables/useConfirm.ts
  - app/components/ui/UiModal.vue
  - app/composables/useOverlayStack.ts
  - app/composables/useScrollLock.ts
  - app/composables/useFocusTrap.ts
  - app/composables/useReducedMotion.ts
  - app/composables/useScrollEdges.ts
  - app/components/ui/UiButton.vue
  - app/components/ui/UiInput.vue
status: stable
order: 21
---

## Приклад

::component-preview{name="confirm-basic" stage="min-h-32"}
::

## Використання

```ts
const { confirm, alert, prompt } = useConfirm()

if (await confirm('Видалити запис?')) {
  await removeRecord()
}

const name = await prompt({
  title: 'Нова назва',
  input: { label: 'Назва', required: true },
})
if (name !== null) await rename(name)
```

Рендерер `UiConfirmDialog` монтується **рівно один раз**, зазвичай в
`app.vue` поруч із `UiToaster`.

### Перехід на іншу сторінку

Діалог живе в `app.vue`, тож перехід сам його не закриває: питання про
запис, якого на екрані вже немає, лишалося б відкритим. `cancelConfirm()`
закриває його як «скасовано» — `await` отримає `false`, а для `prompt` —
`null`. Без відкритого діалогу не робить нічого.

```ts
// app.vue
const { cancelConfirm } = useConfirm()
useRouter().afterEach(() => cancelConfirm())
```

## API

::component-api
::

Сам `UiConfirmDialog` лише малює вікно. Викликають його через `useConfirm()`.

### useConfirm()

| Метод | Призначення |
| --- | --- |
| `confirm(options): Promise<boolean>` | Питання «так/ні». `true` — підтвердили, `false` — скасували або закрили. |
| `alert(options): Promise<boolean>` | Повідомлення з однією кнопкою. `true` — натиснули її, `false` — закрили інакше. |
| `prompt(options): Promise<string \| null>` | Запит рядка. `null` — скасували. |
| `cancelConfirm(): void` | Закриває відкритий діалог як «скасовано». |

Замість об'єкта `confirm` і `alert` приймають рядок — це `message`.

| Опція | Типово | Призначення |
| --- | --- | --- |
| `title` | «Підтвердіть дію» | Заголовок вікна. |
| `message` | — | Текст під заголовком. |
| `confirmText` | «Підтвердити», в `alert` — «Зрозуміло» | Підпис головної кнопки. Краще дія, ніж «Так»: «Видалити». |
| `cancelText` | «Скасувати» | Підпис кнопки скасування. |
| `danger` | `false` | Небезпечний тон головної кнопки; фокус отримує «Скасувати». |
| `hideCancel` | `false` | Без кнопки скасування. В `alert` увімкнено завжди. |
| `input` | — | Поле в `prompt`: `label`, `placeholder`, `initialValue`, `required`. З `required` порожнє значення не підтверджується. |

## Коли використовувати

Перед незворотною дією: видалення, скасування підписки, вихід без
збереження.

## Коли НЕ використовувати

Не питайте підтвердження перед дією, яку легко скасувати. Зайве
підтвердження навчає натискати «Так» не читаючи — і тоді воно не спрацює
там, де справді потрібне. Краще дія + можливість скасувати.

Не використовуйте `window.confirm`: він блокує потік, не стилізується, у
деяких браузерах вимикається галочкою «більше не показувати» і не працює в
iframe із sandbox.

## Доступність

Побудований на `UiModal`, а не на власній розмітці — щоб пастка фокуса,
блокування прокрутки і стек шарів були ті самі. Діалог підтвердження майже
завжди відкривається **поверх іншого оверлея**, і саме там власна
реалізація z-index ламалася б.

`confirm` і `alert` мають `role="alertdialog"`, а текст повідомлення
прив'язаний через `aria-describedby`: фокус одразу стає на кнопку, і без
цього скрінрідер оголошував лише «Підтвердіть дію, діалог — Скасувати,
кнопка», не кажучи, що саме видаляється. `prompt` — звичайний `dialog`:
це запит даних, а не попередження.

Фокус ставиться на кнопку підтвердження, а для `prompt` — у поле введення;
`Enter` у полі підтверджує. Виняток — `danger: true`: там фокус отримує
«Скасувати», бо діалог з'являється раптово й Enter, натиснутий за інерцією,
не має незворотно нічого видаляти.

Віддається фокус через проп `initialFocus` самої `UiModal`. Власний
`.focus()` після `nextTick` тут не працює: модалка ставить фокус усередині
`focusTrap.activate()`, тобто пізніше за будь-який `watch` у рендерері, і
мовчки його перебиває.

Повторний виклик, поки попередній діалог відкритий, закриває перший як
«скасовано». Інакше його проміс не зарезолвився б ніколи, і `await` на
ньому завис би назавжди. Фокус тоді ставиться наново: з «Підтвердити» він
не опиняється сам собою на «Видалити».

На сервері `confirm`, `alert` і `prompt` одразу відповідають «скасовано»
(`false` чи `null`): стан модуля спільний для всіх запитів, а проміс, що
ніколи не резолвиться, підвісив би рендер.
