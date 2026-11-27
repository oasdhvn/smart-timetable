import type { ChangePreview } from '../../lib/types'
import { toolLabel } from '../../lib/tools'
import { Modal } from '../layout/Modal'

interface ConfirmChangeCardProps {
  preview: ChangePreview | null
  toolName: string
  onApprove: () => void
  onReject: () => void
}

export function ConfirmChangeCard({
  preview,
  toolName,
  onApprove,
  onReject,
}: ConfirmChangeCardProps) {
  if (!preview) return null

  return (
    <Modal
      open
      title={preview.title}
      subtitle={`来自助手的「${toolLabel(toolName)}」操作，确认后才会写入课表`}
      onClose={onReject}
      width={480}
      footer={
        <>
          <button className="btn btn--ghost" onClick={onReject}>
            取消
          </button>
          <button className="btn btn--primary" onClick={onApprove}>
            确认修改
          </button>
        </>
      }
    >
      <div className="diff-list">
        {preview.diffs.map((diff) => (
          <div key={`${diff.field}-${diff.label}`} className="diff-row">
            <span className="tiny">{diff.label}</span>
            <span className="diff-row__values">
              <em>{diff.before}</em>
              <span className="diff-arrow">→</span>
              <strong>{diff.after}</strong>
            </span>
          </div>
        ))}
      </div>

      {preview.conflict ? (
        <div className="conflict-box" style={{ marginTop: 12 }}>
          <strong>注意：{preview.conflict}</strong>
          <p className="tiny">确认后仍会写入，你可以之后在课表里手动调整。</p>
        </div>
      ) : (
        <p className="tiny" style={{ marginTop: 12 }}>
          影响 {preview.affected} 条记录，未检测到时间冲突。
        </p>
      )}
    </Modal>
  )
}
