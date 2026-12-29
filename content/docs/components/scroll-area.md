---
title: ScrollArea
description: Нативна scroll-область із edge affordance, подіями меж і програмним API.
component: UiScrollArea
dependsOn:
  - app/composables/useUiText.ts
  - app/composables/useReducedMotion.ts
emitDescriptions:
  scroll: Нативна подія прокрутки.
  reachStart: Прокрутка вперше досягла початку.
  reachEnd: Прокрутка вперше досягла кінця.
status: stable
order: 49
---

## Приклад

::component-preview{name="scroll-area-basic" stage="min-h-80"}
::

## API

::component-api
::

## Коли використовувати

Коли частині інтерфейсу потрібна власна вертикальна чи горизонтальна
прокрутка — sidebar, журнал подій, довга панель або таблиця. Компонент додає
лише affordance й події, не замінюючи механізм браузера.

## Коли НЕ використовувати

Не огортайте ним всю сторінку й не створюйте вкладені scroll-контейнери без
необхідності. Для тисяч однотипних рядків використовуйте `UiVirtualList`.

## Висота

Задайте `height` чи `max-height` — або клас на самому компоненті: `h-40`,
`flex-1` у колонці. Без обмеження висоти прокручується сторінка, а не область.

Рамку, тло й заокруглення теж задають класами на компоненті. За `rounded-card`
на корені заокруглюються і вміст, і затемнення країв, і фокус-кільце.

## Доступність

Viewport лишається нативним overflow-контейнером, фокусується клавіатурою і
має іменовану `region`. PageUp, PageDown, Home, End, wheel і touch працюють
без кастомного перехоплення. `scrollToStart()` і `scrollToEnd()` при
`prefers-reduced-motion` переходять одразу, без плавного руху.
