import type { ClientKeyEvent, ClientModule, ClientPointerEvent } from 'claude-code'

import { MAX_KEEPWARM_HOURS, SLIDER_TRACK_COLS, clampKeepWarmHours, sliderHoursAt, sliderThumbAt } from './cache'

export type KeepWarmSliderProps = {
  hours: number
  leftText: string
}

type SliderState = {
  dragging: boolean
  hours: number
  lastPropHours: number
}

const KeepWarmSlider: ClientModule<KeepWarmSliderProps, SliderState> = (props, surface) => {
  const { Box, Text } = surface.elements
  const propHours = clampKeepWarmHours(typeof props?.hours === 'number' ? props.hours : 0)
  const leftText = typeof props?.leftText === 'string' ? props.leftText : ''
  const st = surface.state
  const isDragging = st?.dragging === true
  const shownHours = isDragging || (st && st.lastPropHours === propHours) ? st!.hours : propHours
  const showLeft = !isDragging && shownHours > 0 && leftText && propHours === shownHours
  const label = shownHours === 0 ? 'Off' : showLeft ? `${shownHours}h · ${leftText}` : `${shownHours}h`

  // Fixed track geometry (25 cells = one per hour 0..24) independent of label width so
  // every hour is reachable and pointer mapping never shifts when dragging hides time-left text.
  const trackCols = SLIDER_TRACK_COLS
  const thumb = sliderThumbAt(shownHours, trackCols)
  const before = '━'.repeat(thumb)
  const after = '─'.repeat(Math.max(0, trackCols - 1 - thumb))

  surface.onPointer((e: ClientPointerEvent) => {
    if (e.type === 'down' && (!e.button || e.button === 'left')) {
      const hours = sliderHoursAt(e.x, trackCols)
      surface.setState({ dragging: true, hours, lastPropHours: propHours })
    } else if (e.type === 'move' && (surface.state?.dragging || e.button === 'left')) {
      const hours = sliderHoursAt(e.x, trackCols)
      if (!surface.state?.dragging || surface.state.hours !== hours) {
        surface.setState({ dragging: true, hours, lastPropHours: propHours })
      }
    } else if (e.type === 'up' && (surface.state?.dragging || e.button === 'left')) {
      const hours = sliderHoursAt(e.x, trackCols)
      surface.setState({ dragging: false, hours, lastPropHours: propHours })
      surface.post({ hours })
    }
  })

  surface.onKey((e: ClientKeyEvent) => {
    let next: number | undefined
    if (e.key === 'left') next = clampKeepWarmHours(shownHours - 1)
    else if (e.key === 'right') next = clampKeepWarmHours(shownHours + 1)
    else if (e.key === 'home') next = 0
    else if (e.key === 'end') next = MAX_KEEPWARM_HOURS
    if (next === undefined || next === shownHours) return
    surface.setState({ dragging: false, hours: next, lastPropHours: propHours })
    surface.post({ hours: next })
  })

  const isOn = shownHours > 0
  return (
    <Box flexDirection="row">
      <Text color={isOn ? 'success' : undefined}>{before}</Text>
      <Text bold color={isOn ? 'success' : undefined}>
        ●
      </Text>
      <Text dimColor>{after}</Text>
      <Text> </Text>
      <Text bold={isOn} color={isOn ? 'success' : undefined} dimColor={!isOn}>
        {label}
      </Text>
    </Box>
  )
}

export default KeepWarmSlider
