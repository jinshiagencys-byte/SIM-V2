import { FilesWorkspace } from '@/src/components/files/FilesWorkspace'
import { ToastProvider } from '@/src/components/ui/OverlayPrimitives'

export default function App() {
  return (
    <ToastProvider>
      <FilesWorkspace />
    </ToastProvider>
  )
}
