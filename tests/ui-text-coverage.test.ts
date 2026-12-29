import { describe, expect, it } from 'vitest'
import { findUntranslated } from '../scripts/untranslated'

const sfc = (script: string, template: string) =>
  `<script setup lang="ts">\n${script}\n</script>\n\n<template>\n${template}\n</template>\n`
const texts = (source: string, path = 'UiExample.vue') => findUntranslated(source, path).map((found) => found.text)

describe('findUntranslated', () => {
  it('знаходить підпис у тексті, атрибуті, виразі та скрипті', () => {
    expect(texts(sfc('', '<p>Немає даних</p>'))).toEqual(['Немає даних'])
    expect(texts(sfc('', '<button aria-label="Закрити" />'))).toEqual(['aria-label="Закрити"'])
    expect(texts(sfc('', `<button :title="open ? 'Згорнути' : 'Розгорнути'" />`))).toEqual(['Згорнути', 'Розгорнути'])
    expect(texts(sfc('', '<p>{{ `${count} з ${total}` }}</p>'))).toEqual(['з'])
    expect(texts(sfc("announcement.value = 'Готово'", '<p />'))).toEqual(['Готово'])
  })

  it('вказує рядок у файлі, а не в блоці', () => {
    expect(findUntranslated(sfc('', '<div>\n  <p>Текст</p>\n</div>'), 'UiExample.vue')).toEqual([{ line: 7, text: 'Текст' }])
  })

  it('приймає загорнуте: літерал, вибір із двох, вкладене в шаблонний рядок', () => {
    expect(texts(sfc('', `<p :title="uiText(open ? 'Згорнути' : 'Розгорнути')">{{ uiText('Немає даних') }}</p>`))).toEqual([])
    expect(texts(sfc("label += ` — ${uiText('початок')}`", '<p />'))).toEqual([])
  })

  it('значення підстановки — теж підпис', () => {
    expect(texts(sfc('', `<p>{{ uiText('{size} {unit}', { size, unit: 'МБ' }) }}</p>`))).toEqual(['МБ'])
  })

  it('типове значення пропса правильне лише разом із загортанням у місці вжитку', () => {
    const script = "withDefaults(defineProps<{ emptyText?: string }>(), { emptyText: 'Порожньо' })"
    expect(texts(sfc(script, '<p>{{ emptyText }}</p>'))).toEqual(['Порожньо'])
    expect(texts(sfc(script, '<p>{{ uiText(emptyText) }}</p>'))).toEqual([])
  })

  it('словник форм правильний, якщо загорнуто вибір із нього', () => {
    const forms = "const FORMS = { one: 'відгук', other: 'відгуку' }"
    expect(texts(`${forms}\nexport const word = uiText(FORMS[rule])`, 'reviews.ts')).toEqual([])
    expect(texts(`${forms}\nexport const word = FORMS[rule]`, 'reviews.ts')).toEqual(['відгук', 'відгуку'])
  })

  it('не чіпає коментарі, типи й повідомлення розробнику', () => {
    const script = "// Коментар\n/** Опис */\ntype Side = 'ліворуч'\nconsole.warn('Погане значення')\nthrow new Error('Немає реєстру')"
    expect(texts(sfc(script, '<!-- Пояснення --><p>{{ value }}</p>'))).toEqual([])
  })
})
