<template>
  <v-container class="page-shell">
    <PageTitle title="Settings" icon="mdi-cog" />

    <v-tabs class="mb-6" color="primary" aria-label="Settings">
      <v-tab :to="{ name: 'tokens' }" prepend-icon="mdi-key">API tokens</v-tab>
      <v-tab :to="{ name: 'notifications' }" prepend-icon="mdi-bell-outline">Notifications</v-tab>
    </v-tabs>

    <!-- A new token is shown only once, so changing tab must not throw it away. -->
    <router-view v-slot="{ Component }">
      <keep-alive>
        <component :is="Component" />
      </keep-alive>
    </router-view>
  </v-container>
</template>

<script setup>
import PageTitle from '@/components/PageTitle.vue'
</script>
