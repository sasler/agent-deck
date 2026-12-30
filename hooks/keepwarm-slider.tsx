import type { ClientKeyEvent, ClientModule, ClientPointerEvent } from 'claude-code'

import { MAX_KEEPWARM_HOURS, clampKeepWarmHours, sliderHoursAt, sliderLayout, sliderPointerX, sliderThumbAt } from './cache'

export type KeepWarmSliderProps = {
  hours: number
  leftText: string
}

type SliderState = {
  dragging: boolean
  hours: number
  lastPropHours: number
  /** The track width a drag started on, kept until it ends so the hour under a cell never moves mid-drag. */
  dragTrack?: number
}

// The slider draws in the surface's monospace cells (`mono`), the metric its pointer
// events use, so the thumb sits under the pointer in the desktop app as in a terminal.
// The track fits the room the region gets (6 to 25 cells): a narrow track picks the
// hour from the pointer's sub-cell position where the surface reports one, and the
// arrow keys always step one hour, so every hour stays reachable.
const KeepWarmSlider: ClientModule<KeepWarmSliderProps, SliderState> = (props, surface) => {
  const { Box, Text } = surface.elements
  const propHours = clampKeepWarmHours(typeof props?.hours === 'number' ? props.hours : 0)
  const leftText = typeof props?.leftText === 'string' ? props.leftText : ''
  const st = surface.state
  // A new window is the truth again. Without this, going back to an earlier value by another way
  // (it ran out, or /keepwarm off) would show what was picked here before it.
  if (st && !st.dragging && st.lastPropHours !== propHours) surface.setState({ dragging: false, hours: propHours, lastPropHours: propHours })
  const isDragging = st?.dragging === true
  const shownHours = isDragging || (st && st.lastPropHours === propHours) ? st!.hours : propHours

  const layout = sliderLayout(surface.columns)
  const trackCols = isDragging && st?.dragTrack ? st.dragTrack : layout.track
  const showLeft = layout.isLong && !isDragging && shownHours > 0 && leftText && propHours === shownHours
  const label = shownHours === 0 ? 'Off' : showLeft ? `${shownHours}h · ${leftText}` : `${shownHours}h`

  const thumb = sliderThumbAt(shownHours, trackCols)
  const before = ' '.repeat(thumb)
  const after = ' '.repeat(Math.max(0, trackCols - 1 - thumb))

  const hoursAt = (e: ClientPointerEvent, track: number) => sliderHoursAt(sliderPointerX(e.x, e.fine?.x), track)

  surface.onPointer((e: ClientPointerEvent) => {
    const cur = surface.state
    if (e.type === 'down' && (!e.button || e.button === 'left')) {
      const track = layout.track
      surface.setState({ dragging: true, hours: hoursAt(e, track), lastPropHours: propHours, dragTrack: track })
    } else if (e.type === 'move' && cur?.dragging) {
      const hours = hoursAt(e, cur.dragTrack ?? layout.track)
      if (cur.hours !== hours) surface.setState({ ...cur, hours })
    } else if (e.type === 'up' && cur?.dragging) {
      const hours = hoursAt(e, cur.dragTrack ?? layout.track)
      surface.setState({ dragging: false, hours, lastPropHours: propHours })
      surface.post({ hours })
    }
  })

  surface.onKey((e: ClientKeyEvent) => {
    // Read the latest state, not this draw's: two presses can land before the next frame.
    const cur = surface.state
    const at = cur && (cur.dragging || cur.lastPropHours === propHours) ? cur.hours : propHours
    let next: number | undefined
    if (e.key === 'left' || e.key === 'down') next = clampKeepWarmHours(at - 1)
    else if (e.key === 'right' || e.key === 'up') next = clampKeepWarmHours(at + 1)
    else if (e.key === 'home') next = 0
    else if (e.key === 'end') next = MAX_KEEPWARM_HOURS
    if (next === undefined || next === at) return
    surface.setState({ dragging: false, hours: next, lastPropHours: propHours })
    surface.post({ hours: next })
  })

  // A solid bar, one full cell tall, painted with cell backgrounds so it needs no
  // glyph a font may lack: green up to the thumb, a muted grey after it, and the
  // thumb a cell in the text colour that stands out against both.
  const isOn = shownHours > 0
  return (
    <Box flexDirection="row">
      {thumb > 0 && (
        <Text mono backgroundColor="success">
          {before}
        </Text>
      )}
      <Text mono backgroundColor="text"> </Text>
      {after.length > 0 && (
        <Text mono backgroundColor="subtle">
          {after}
        </Text>
      )}
      <Text mono> </Text>
      <Text mono bold color={isOn ? 'success' : 'text'}>
        {label}
      </Text>
    </Box>
  )
}

export default KeepWarmSlider
