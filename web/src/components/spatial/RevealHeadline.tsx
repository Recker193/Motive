import { motion } from 'motion/react'
import { useMotionEnabled, MOTION_EASE } from '@/lib/motion'

/** Headline whose words rise into place one after another. Plain text when motion is reduced. */
export function RevealHeadline({ text }: { text: string }) {
  const motionOn = useMotionEnabled()
  if (!motionOn) return <>{text}</>
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {text.split(' ').map((w, i) => (
          <span key={i} className="inline-block overflow-hidden pb-[0.12em] align-bottom">
            <motion.span
              className="inline-block"
              initial={{ y: '105%', opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ duration: 0.7, delay: 0.08 * i, ease: MOTION_EASE }}
            >
              {w}&nbsp;
            </motion.span>
          </span>
        ))}
      </span>
    </>
  )
}
