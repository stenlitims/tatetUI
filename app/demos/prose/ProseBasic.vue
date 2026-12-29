<script setup lang="ts">
import UiProse from '~/components/ui/UiProse.vue'

/**
 * Демо не імпортує tiptap узагалі — саме тому воно доводить, що ui-prose
 * корисний сам по собі, як читалка вмісту з бази.
 */
const html = `
<h2>Оформлення вмісту</h2>
<p class="typography-lead">Вступний абзац, більший за основний текст.</p>
<p>Абзац зі <strong>жирним</strong>, <em>курсивом</em>, <u>підкресленням</u>,
<code>інлайновим кодом</code> та <a href="#приклад">посиланням</a>. Є і
<span style="color: var(--danger)">колір</span>, і
<mark style="background-color: #fef08a">маркер</mark>.</p>

<blockquote data-blockquote-type="info"><p>Іконка малюється через CSS, а не розмітку — інакше
серверний санітайзер зніс би її, і варіант виродився б у звичайну цитату.</p></blockquote>

<blockquote data-blockquote-type="warning"><p>Попередження.</p></blockquote>

<blockquote data-blockquote-type="danger"><p>Помилка або незворотна дія.</p></blockquote>

<h3>Списки</h3>
<ul><li>Перший рівень
  <ul><li>другий — коло
    <ul><li>третій — квадрат</li></ul></li></ul></li>
<li>Ще пункт</li></ul>

<h3>Таблиця</h3>
<table><tbody><tr><th>Токен</th><th>Роль</th></tr>
<tr><td><code>--ink</code></td><td>основний текст</td></tr>
<tr><td><code>--ink-muted</code></td><td>другорядний текст</td></tr>
<tr><td><code>--line</code></td><td>межі</td></tr></tbody></table>
<p class="typography-caption">Підпис до таблиці</p>

<pre><code>const html = editor.getHTML()</code></pre>
`
</script>

<template>
  <div class="w-full">
    <UiProse :html="html" as="article" />
  </div>
</template>
