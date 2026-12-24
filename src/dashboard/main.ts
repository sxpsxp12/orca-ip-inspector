import './appearance.ts'
import { nativeBridge } from './bridge.ts'
import { mountDashboard } from './view.ts'

const root = document.querySelector<HTMLElement>('#dashboard')
if (root) mountDashboard(root, nativeBridge)
