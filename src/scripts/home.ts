import { startForms } from './forms/form'
import { startHero } from './hero/hero'
import { startSections } from './sections'

startHero()
startSections()
if (import.meta.env.VITE_FORMS !== 'none') startForms()
