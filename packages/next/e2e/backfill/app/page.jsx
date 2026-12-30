'use client'

import { useState } from 'react'

export default function Page() {
  const [name, setName] = useState('')
  // Nothing but this expression puts the class name together.
  return <button className={'(top:3px) swiper-slide ' + (name && ['bg', name].join('-'))} onClick={() => setName('probe')}>Probe</button>
}
