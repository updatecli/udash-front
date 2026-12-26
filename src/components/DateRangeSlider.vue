<template>
  <!-- Date Range Labels

       Oldest on the left, newest on the right, matching the mirrored slider below:
       modelValue[0] is "now" and larger steps go further back, so the second entry is
       the one that starts the range. -->
  <v-row class="mb-0">
    <v-col cols="6" class="text-left">
      <template v-if="isUnbounded(modelValue[1])">
        <div class="date-range-value">Any time</div>
        <div class="date-range-hint text-medium-emphasis">No lower limit</div>
      </template>
      <template v-else>
        <div class="date-range-value">{{ stepToHumanDate(modelValue[1]) }}</div>
        <div class="date-range-hint text-medium-emphasis">{{ describeRelativeStep(modelValue[1]) }}</div>
      </template>
    </v-col>
    <v-col cols="6" class="text-right">
      <div class="date-range-value">{{ stepToHumanDate(modelValue[0]) }}</div>
      <div class="date-range-hint text-medium-emphasis">{{ describeRelativeStep(modelValue[0]) }}</div>
    </v-col>
  </v-row>
  <v-row>
    <v-col cols="12">
      <v-range-slider
        v-model="sliderRange"
        :reverse="false"
        :min="0"
        :max="maxDateStep"
        :step="1"
        :ticks="sliderTicks"
        show-ticks="always"
        tick-size="3"
        class="py-2"
        :strict="true"
        :disabled="disabled"
        aria-label="Date range"
      />
    </v-col>
  </v-row>
</template>

<script>
import { getMaxHistoryDays } from '@/composables/runtime';
import { DAY_STEP_OFFSET, describeRelativeStep, getMaxDateStep } from '@/composables/date';

// DateRangeSlider picks a range of "steps ago", as [newest, oldest]. Below 24 a step is
// an hour, above it a day: see DAY_STEP_OFFSET. The range stays in steps rather than
// dates so a filter can persist it and share it in a URL, and it still means "the last
// day" when the link is opened a week later.
export default {
  name: 'DateRangeSlider',

  props: {
    modelValue: {
      type: Array,
      required: true,
    },
    disabled: {
      type: Boolean,
      default: false,
    },
    // unboundedOldest makes the far end mean "any time" rather than the history window,
    // for dates the reports history does not bound, such as when an advisory was found.
    unboundedOldest: {
      type: Boolean,
      default: false,
    },
  },

  emits: ['update:modelValue'],

  data: () => ({
    nowTicker: null,
    nowRefreshKey: 0,
  }),

  computed: {
    // isCompactDisplay marks the width below which the endpoint labels have to give
    // something up. It is Vuetify's xs breakpoint, the same 600px the scoped media query
    // uses, so the CSS and the JS never disagree about what counts as a small screen.
    isCompactDisplay() {
      return this.$vuetify.display.xs
    },

    // The ticks need more room than the endpoint labels, so they switch at a different
    // width. Measured, the full set of anchors stops overlapping around 768px, hence
    // smAndDown here and xs above.
    hasCrowdedTicks() {
      return this.$vuetify.display.smAndDown
    },

    // sliderTicks marks a few anchors along the slider so the scale is readable.
    // Labelling every step does not work once the range spans weeks, and the two labels
    // above the slider already show the exact start and end.
    sliderTicks() {
      const ticks = {}
      const maxDays = getMaxHistoryDays()

      // Vuetify positions every tick label absolutely and never skips one, so anchors
      // that are close together print on top of each other. On a phone the track is
      // about 190px, enough for the two ends and one anchor between them. We keep the
      // middle anchor because the scale is not linear (an hour and a day are both one
      // step), and the two ends alone would be misleading.
      const farEnd = this.unboundedOldest ? 'any time' : `${maxDays} days`

      if (this.hasCrowdedTicks) {
        ticks[this.toSliderValue(maxDays + DAY_STEP_OFFSET)] = farEnd
        ticks[this.toSliderValue(DAY_STEP_OFFSET + 1)] = '1 day'
        ticks[this.toSliderValue(0)] = 'now'
        return ticks
      }

      const hourAnchors = { 0: 'now', 6: '6h', 12: '12h', 18: '18h' }
      Object.entries(hourAnchors).forEach(([step, label]) => {
        ticks[this.toSliderValue(Number(step))] = label
      })

      const dayAnchors = [1, 7, 14, 30, 60, 90, 180, 365].filter((days) => days <= maxDays)

      // Always mark the far end, so it is clear how far back the filter reaches.
      if (!dayAnchors.includes(maxDays)) {
        dayAnchors.push(maxDays)
      }

      dayAnchors.forEach((days) => {
        ticks[this.toSliderValue(days + DAY_STEP_OFFSET)] = days === 1 ? '1 day' : `${days} days`
      })
      if (this.unboundedOldest) {
        ticks[this.toSliderValue(maxDays + DAY_STEP_OFFSET)] = farEnd
      }

      return ticks
    },

    // sliderRange shows the range like a timeline, oldest on the left and now on the
    // right. modelValue itself stays in "steps ago", so nothing downstream has to know
    // about the flip.
    //
    // We mirror the values instead of using the slider's reverse prop. With reverse,
    // the ticks at the minimum and maximum stay on the original ends, which puts "now"
    // and the oldest label on the wrong sides.
    sliderRange: {
      get() {
        return [this.toSliderValue(this.modelValue[1]), this.toSliderValue(this.modelValue[0])]
      },
      set(value) {
        const [older, newer] = [...value].sort((a, b) => a - b)
        this.update([this.toSliderValue(newer), this.toSliderValue(older)])
      },
    },

    // maxDateStep is how far the slider reaches. It comes from the instance's
    // configured history window.
    maxDateStep() {
      return getMaxDateStep()
    },
  },

  watch: {
    modelValue: {
      handler() {
        this.syncNowAutoUpdate()
      },
      immediate: true,
    },
  },

  beforeUnmount() {
    this.cancelAutoUpdate()
  },

  methods: {
    describeRelativeStep,

    isUnbounded(step) {
      return this.unboundedOldest && step >= this.maxDateStep
    },

    // update keeps the two ends apart: an empty range would match nothing.
    update([newest, oldest]) {
      if (newest === oldest) {
        if (newest === 0) {
          oldest = 1
        } else {
          newest -= 1
        }
      }

      this.$emit('update:modelValue', [newest, oldest])
    },

    // toSliderValue mirrors a step across the track. It is its own inverse, so the
    // same call converts in both directions.
    toSliderValue(step) {
      return this.maxDateStep - step
    },

    cancelAutoUpdate() {
      if (this.nowTicker) {
        clearInterval(this.nowTicker)
        this.nowTicker = null
      }
    },

    // A range reaching now moves with the clock, so its labels are redrawn every 30s.
    syncNowAutoUpdate() {
      if (!this.modelValue.includes(0)) {
        this.cancelAutoUpdate()
        return
      }

      if (this.nowTicker) {
        return
      }

      this.nowTicker = setInterval(() => {
        this.nowRefreshKey += 1
      }, 30000)
    },

    stepToDate(step) {
      this.nowRefreshKey
      const date = new Date(Date.now())

      if (step < 24) {
        date.setHours(date.getHours() - step)
      } else {
        date.setDate(date.getDate() - (step - DAY_STEP_OFFSET))
      }

      return date
    },

    // When space runs out, the weekday is the first thing we drop. The date next to it
    // already implies it, and it takes about five characters on a line that barely fits
    // on a phone.
    formatHumanDate(date) {
      return new Intl.DateTimeFormat(undefined, {
        ...(this.isCompactDisplay ? {} : { weekday: 'short' }),
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }).format(date)
    },

    stepToHumanDate(step) {
      return this.formatHumanDate(this.stepToDate(step))
    },
  },
}
</script>

<style scoped>
/* Plain text instead of a readonly text field. A solo variant uses about 32px of input
   padding on each side, which is most of the room a phone has for a date, and the box
   suggests a value the reader could type into. Text also wraps where an input clips, so
   a longer locale format goes onto a second line instead of losing its end. */
.date-range-value {
  font-size: 0.85rem;
  line-height: 1.25;
}

.date-range-hint {
  font-size: 0.75rem;
  line-height: 1.25;
}

/* Kept in step with isCompactDisplay, which drops the weekday at the same width. */
@media (max-width: 600px) {
  .date-range-value {
    font-size: 0.8125rem;
  }
}

/* The tick labels keep their default size on a wide track and shrink on a narrow one.
   That gives the three remaining anchors enough room not to overlap at 320px. */
@media (max-width: 960px) {
  .v-slider :deep(.v-slider-track__tick-label) {
    font-size: 0.75rem;
  }
}
</style>
