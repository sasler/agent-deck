import type { ClientKeyEvent, ClientModule, ClientPointerEvent } from 'claude-code'

import { PRIORITY_STEPS, clampPriority, priorityAt, priorityLayout, priorityStopAt, sliderPointerX } from './cache'

export type PrioritySliderProps = {
  priority: number
  /** The five steps' names, lowest cost first. */
  names: string[]
  /** Grey while delegation is off: the step is kept, but Claude isn't told it. */
  isOn: boolean
}

type SliderState = {
  dragging: boolean
  step: number
  /** The saved step this state was made from: once the saved one changes, it is what shows. */
  from: number
  /** The track width a drag started on, kept until it ends so a stop never moves under the pointer. */
  dragTrack?: number
}

// Drawn like the keep-warm slider: a solid bar in the surface's monospace cells, filled up to the
// thumb. A dot marks each of the five stops, so it reads as steps, not as an amount.
const PrioritySlider: ClientModule<PrioritySliderProps, SliderState> = (props, surface) => {
  const { Box, Text } = surface.elements
  const saved = clampPriority(typeof props?.priority === 'number' ? props.priority : 3)
  const names = Array.isArray(props?.names) ? props.names : []
  const st = surface.state
  // A saved step that arrived is the truth again. Without this, a later change back to the old
  // step (the command, another session) would bring back what was picked here before it.
  if (st && !st.dragging && st.from !== saved) surface.setState({ dragging: false, step: saved, from: saved })
  const isDragging = st?.dragging === true
  const step = st && (isDragging || st.from === saved) ? st.step : saved

  const layout = priorityLayout(surface.columns)
  const track = isDragging && st?.dragTrack ? st.dragTrack : layout.track
  const pointerX = (e: ClientPointerEvent) => sliderPointerX(e.x, e.fine?.x)

  surface.onPointer((e: ClientPointerEvent) => {
    const cur = surface.state
    if (e.type === 'down' && (!e.button || e.button === 'left')) {
      // The name right of the track is no part of it: a click there would jump to the last step.
      if (pointerX(e) > layout.track) return
      surface.setState({ dragging: true, step: priorityAt(pointerX(e), layout.track), from: saved, dragTrack: layout.track })
    } else if (e.type === 'move' && cur?.dragging) {
      const next = priorityAt(pointerX(e), cur.dragTrack ?? layout.track)
      if (next !== cur.step) surface.setState({ ...cur, step: next })
    } else if (e.type === 'up' && cur?.dragging) {
      const next = priorityAt(pointerX(e), cur.dragTrack ?? layout.track)
      surface.setState({ dragging: false, step: next, from: saved })
      if (next !== saved) surface.post({ priority: next })
    }
  })

  surface.onKey((e: ClientKeyEvent) => {
    // The latest state, not this draw's: two presses can land before the next frame.
    const cur = surface.state
    const at = cur && (cur.dragging || cur.from === saved) ? cur.step : saved
    let next: number | undefined
    if (e.key === 'left' || e.key === 'down') next = clampPriority(at - 1)
    else if (e.key === 'right' || e.key === 'up') next = clampPriority(at + 1)
    else if (e.key === 'home') next = 1
    else if (e.key === 'end') next = PRIORITY_STEPS
    else if (/^[1-5]$/.test(e.key)) next = Number(e.key)
    if (next === undefined || next === at) return
    surface.setState({ dragging: false, step: next, from: saved })
    surface.post({ priority: next })
  })

  const isOn = props?.isOn === true
  const thumb = priorityStopAt(step, track)
  const stops = new Set(Array.from({ length: PRIORITY_STEPS }, (_, i) => priorityStopAt(i + 1, track)))
  const cells = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => (stops.has(from + i) ? '·' : ' ')).join('')
  const ends = ['Cost', 'Intelligence'] as const
  return (
    <Box flexDirection="column">
      <Box flexDirection="row">
        {thumb > 0 && (
          <Text mono color="inverseText" backgroundColor={isOn ? 'success' : 'inactive'}>
            {cells(0, thumb)}
          </Text>
        )}
        <Text mono backgroundColor="text"> </Text>
        {thumb < track - 1 && (
          <Text mono color="text" backgroundColor="subtle">
            {cells(thumb + 1, track)}
          </Text>
        )}
        <Text mono> </Text>
        <Text mono bold color={isOn ? 'success' : 'text'}>
          {layout.hasName ? (names[step - 1] ?? `${step}/${PRIORITY_STEPS}`) : `${step}/${PRIORITY_STEPS}`}
        </Text>
      </Box>
      {layout.hasEnds && (
        <Text mono dimColor>
          {`${ends[0]}${' '.repeat(Math.max(1, track - ends[0].length - ends[1].length))}${ends[1]}`}
        </Text>
      )}
    </Box>
  )
}

export default PrioritySlider
