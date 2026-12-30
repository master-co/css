<template>
  <button :class="['(top:3px)', 'swiper-slide', name && ['bg', name].join('-')]" @click="name = 'probe'">Probe</button>
</template>

<script setup>
// Nothing but the expression above puts the class name together.
const name = ref('')
</script>
