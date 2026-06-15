import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent
} from 'react'
import type { CompanionBridgeMessage, CompanionCliState } from '../../../shared/companion'
import type { HealthSnapshot } from '../../../shared/system'
import type { RunningSession } from '../../../shared/workspace'
import type { CompanionSpriteStage } from '../companions/companionTypes'
import type { CompanionProgress } from '../lib/companionProgress'
import { CompanionProgressBar } from './CompanionProgressBar'

type CompanionPanelProps = {
  companionName: string
  companionStage: CompanionSpriteStage
  companionState: CompanionCliState
  getMessageColor: (message: CompanionBridgeMessage) => string
  messages: CompanionBridgeMessage[]
  onOpenHealth: () => void
  onResizePointerDown: (event: PointerEvent<HTMLButtonElement>) => void
  progress: CompanionProgress
  runningSessions: RunningSession[]
}

function formatCompanionTime(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(value))
}

function getCompanionStateLabel(state: CompanionCliState): string {
  if (state === 'waiting_input') return 'waiting input'
  return state
}

function getServiceInitial(value: string): string {
  return value.trim().charAt(0).toUpperCase() || '?'
}

function getVisibleServices(snapshot: HealthSnapshot | null): Array<{
  details: string
  id: string
  kind: 'docker'
  label: string
  meta: string
}> {
  if (!snapshot) return []

  return snapshot.docker.containers
    .filter((container) => container.state === 'running')
    .slice(0, 8)
    .map((container) => ({
      details: [
        container.image,
        container.status,
        container.ports,
        container.cpuPercent !== undefined ? `${container.cpuPercent.toFixed(1)}% CPU` : null,
        container.memoryPercent !== undefined
          ? `${container.memoryPercent.toFixed(1)}% memory`
          : null
      ]
        .filter(Boolean)
        .join(' - '),
      id: `docker-${container.id}`,
      kind: 'docker' as const,
      label: container.name,
      meta: 'Docker'
    }))
}

export function CompanionPanel({
  companionName,
  companionStage,
  companionState,
  getMessageColor,
  messages,
  onOpenHealth,
  onResizePointerDown,
  progress,
  runningSessions
}: CompanionPanelProps): React.JSX.Element {
  const terminalScreenRef = useRef<HTMLDivElement | null>(null)
  const [healthSnapshot, setHealthSnapshot] = useState<HealthSnapshot | null>(null)
  const [servicesCollapsed, setServicesCollapsed] = useState(false)
  const latestMessageId = messages.at(-1)?.id
  const latestSignalId = healthSnapshot?.signals.at(-1)?.id
  const visibleServices = getVisibleServices(healthSnapshot)
  const pixelTerminals = useMemo(
    () =>
      runningSessions
        .filter((session) => typeof session.pid === 'number' && session.status === 'running')
        .map((session) => ({
          name: session.name,
          pid: session.pid as number,
          sessionId: session.id
        })),
    [runningSessions]
  )
  const companionSpriteStyle = {
    backgroundImage: `url(${companionStage.spriteUrl})`,
    backgroundSize: `${companionStage.frameColumns * 100}% ${companionStage.frameRows * 100}%`,
    height: `${companionStage.height}px`,
    transform:
      companionStage.offsetX === undefined && companionStage.offsetY === undefined
        ? undefined
        : `translate(${companionStage.offsetX ?? 0}px, ${companionStage.offsetY ?? 0}px)`,
    width: `${companionStage.width}px`
  } as CSSProperties

  useEffect(() => {
    const terminalScreen = terminalScreenRef.current
    if (!terminalScreen) return

    terminalScreen.scrollTop = terminalScreen.scrollHeight
  }, [latestMessageId, latestSignalId])

  const refreshHealthSnapshot = useCallback((): void => {
    void window.api.system
      .getHealthSnapshot({ pixelTerminals })
      .then(setHealthSnapshot)
      .catch(() => setHealthSnapshot(null))
  }, [pixelTerminals])

  useEffect(() => {
    refreshHealthSnapshot()
    const interval = window.setInterval(refreshHealthSnapshot, 1500)
    return () => window.clearInterval(interval)
  }, [refreshHealthSnapshot])

  return (
    <>
      <button
        className="resize-handle resize-handle--column"
        type="button"
        aria-label="Resize companion panel"
        onPointerDown={onResizePointerDown}
      />

      <aside className="companion-panel" aria-label="Companion preview">
        <div className="companion-stage">
          <div className="companion-terminal">
            <header className="companion-terminal-header">
              <div className="terminal-controls" aria-hidden="true">
                <span />
                <span />
                <span />
              </div>
              <strong>{companionName}</strong>
              <small>{getCompanionStateLabel(companionState)}</small>
            </header>
            <div className="companion-terminal-screen" ref={terminalScreenRef}>
              <section className="companion-health-strip">
                <header>
                  <div>
                    <strong>Running services</strong>
                    <span>
                      {visibleServices.length > 0
                        ? `${visibleServices.length} visible now`
                        : 'No active service hints'}
                    </span>
                  </div>
                  <div className="companion-health-actions">
                    <button
                      type="button"
                      className="companion-health-icon-button"
                      aria-label={
                        servicesCollapsed ? 'Expand running services' : 'Minimize running services'
                      }
                      title={servicesCollapsed ? 'Expand services' : 'Minimize services'}
                      onClick={() => setServicesCollapsed((collapsed) => !collapsed)}
                    >
                      {servicesCollapsed ? '+' : '-'}
                    </button>
                    <button type="button" className="companion-health-open" onClick={onOpenHealth}>
                      See more
                    </button>
                  </div>
                </header>
                {!servicesCollapsed ? (
                  <div className="companion-service-list" aria-label="Running services">
                    {visibleServices.map((service) => (
                      <article
                        key={service.id}
                        className={`companion-service companion-service--${service.kind}`}
                        title={service.details}
                      >
                        <span aria-hidden="true">{getServiceInitial(service.label)}</span>
                        <div>
                          <strong>{service.label}</strong>
                          <small>{service.meta}</small>
                          <em>{service.details}</em>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : null}
              </section>

              {(healthSnapshot?.signals ?? []).slice(0, 4).map((signal) => (
                <article
                  key={signal.id}
                  className={`companion-line companion-line--${signal.severity}`}
                  style={
                    {
                      '--message-color':
                        signal.severity === 'critical'
                          ? '#f87171'
                          : signal.severity === 'warning'
                            ? '#f7d56f'
                            : '#4ea1ff'
                    } as CSSProperties
                  }
                >
                  <div className="companion-line-meta">
                    <span>{formatCompanionTime(signal.createdAt)}</span>
                    <strong>Signals & Alerts</strong>
                    {signal.pid ? <small>PID {signal.pid}</small> : <small>{signal.kind}</small>}
                  </div>
                  <p>{signal.message}</p>
                </article>
              ))}

              {messages.map((message) => (
                <article
                  key={message.id}
                  className={`companion-line companion-line--${message.cliState}`}
                  style={{ '--message-color': getMessageColor(message) } as CSSProperties}
                >
                  <div className="companion-line-meta">
                    <span>{formatCompanionTime(message.createdAt)}</span>
                    <strong>{companionName}</strong>
                    {(message.agentName || message.projectName) && (
                      <small>
                        {[message.agentName, message.projectName].filter(Boolean).join(' / ')}
                      </small>
                    )}
                  </div>
                  <p>{message.summary}</p>
                  {message.details && (
                    <pre tabIndex={0} aria-label="Full message details">
                      {message.details}
                    </pre>
                  )}
                </article>
              ))}
            </div>
          </div>

          <div
            className={`pixel-companion pixel-companion--stage-${companionStage.id} pixel-companion--${companionState}`}
            style={companionSpriteStyle}
            aria-hidden="true"
          />
          <div className="shadow" />
          <CompanionProgressBar progress={progress} />
        </div>
      </aside>
    </>
  )
}
