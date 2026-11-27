import { useToast } from '../../store/useToast'

export function ToastHost() {
  const items = useToast((s) => s.items)
  const dismiss = useToast((s) => s.dismiss)

  return (
    <div className="toast-host" aria-live="polite">
      {items.map((item) => (
        <button
          key={item.id}
          className={`toast toast--${item.type}`}
          onClick={() => dismiss(item.id)}
        >
          {item.text}
        </button>
      ))}
    </div>
  )
}
