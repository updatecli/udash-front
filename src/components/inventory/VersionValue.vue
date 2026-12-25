<template>
  <!-- One version as a row shows it. A long value, such as a digest, or a value that is
       not a version, such as a line of a file a target rewrites whole, is shortened in
       the middle; the full value and a copy button are one click away. -->
  <span class="version-value" :class="{ 'version-value--ignored': pkg.skipped }">
    <v-icon
      v-if="pkg.skipped"
      size="x-small"
      class="version-value__ignored"
      :aria-label="ignoredLabel"
      :title="ignoredLabel"
    >mdi-eye-off-outline</v-icon>

    <span v-if="!isLong" class="text-mono">{{ pkg.version }}</span>

    <v-menu v-else location="bottom start" :close-on-content-click="false">
      <template #activator="{ props: activator }">
        <button
          type="button"
          class="version-value__short text-mono"
          v-bind="activator"
          :aria-label="`${pkg.version}, show the full value`"
        >{{ shortenValue(pkg.version, maxLength) }}</button>
      </template>
      <v-card class="version-value__card" max-width="480">
        <v-card-text>
          <p v-if="!recognised" class="text-body-small text-medium-emphasis mb-2">
            This value does not look like a version. The pipeline may update a whole file
            or a field Updatecli reads as text.
          </p>
          <code class="version-value__full">{{ pkg.version }}</code>
        </v-card-text>
        <v-card-actions>
          <v-btn size="small" prepend-icon="mdi-content-copy" @click="copy">{{ copied ? 'Copied' : 'Copy' }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-menu>

    <span v-if="!recognised" class="version-value__note text-body-small text-medium-emphasis">unrecognised value</span>
  </span>
</template>

<script setup>
import { computed, ref } from 'vue'
import { looksLikeVersion, shortenValue } from '@/composables/inventory'

const props = defineProps({
  // pkg is a package version as the inventory returns it.
  pkg: { type: Object, required: true },
  maxLength: { type: Number, default: 24 },
})

const copied = ref(false)

const isLong = computed(() => String(props.pkg.version || '').length > props.maxLength)
const recognised = computed(() => looksLikeVersion(props.pkg.version))

const ignoredLabel = computed(() => {
  const by = props.pkg.skipped_by ? ` by ${props.pkg.skipped_by}` : ''
  const reason = props.pkg.skipped_reason ? `: ${props.pkg.skipped_reason}` : ''
  return `Ignored${by}${reason}`
})

async function copy() {
  try {
    await navigator.clipboard.writeText(props.pkg.version)
    copied.value = true
    setTimeout(() => {
      copied.value = false
    }, 2000)
  } catch {
    // Without clipboard access the value stays selectable in the card.
  }
}
</script>

<style scoped>
.version-value {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  min-width: 0;
}

.version-value__ignored {
  align-self: center;
}

/* An ignored version stays readable: the icon says it, the faded value backs it up. */
.version-value--ignored .text-mono {
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}

.version-value__short {
  white-space: nowrap;
  border: 0;
  background: none;
  padding: 0;
  font: inherit;
  color: inherit;
  text-decoration: underline dotted;
  text-underline-offset: 3px;
  cursor: pointer;
}

.version-value__full {
  display: block;
  font-family: var(--udash-font-mono);
  font-size: 0.8125rem;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  user-select: all;
}

.version-value__note {
  white-space: nowrap;
}
</style>
