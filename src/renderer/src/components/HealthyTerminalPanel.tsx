import { useCallback, useEffect, useMemo, useState } from 'react'
import type {
  DockerActionRequest,
  HealthDockerContainer,
  HealthSnapshot,
  StopLocalServiceRequest
} from '../../../shared/system'
import type { RunningSession } from '../../../shared/workspace'

type HealthyTerminalPanelProps = {
  runningSessions: RunningSession[]
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '--'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${units[unitIndex]}`
}

function Meter({ label, value }: { label: string; value: number }): React.JSX.Element {
  const rounded = Math.round(value)
  return (
    <div className="health-meter">
      <div className="health-meter__header">
        <span>{label}</span>
        <strong>{rounded}%</strong>
      </div>
      <div
        className="health-meter__track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={rounded}
      >
        <span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      </div>
    </div>
  )
}

function containerMemory(container: HealthDockerContainer): string {
  if (!container.memoryUsageBytes && !container.memoryLimitBytes) return '--'
  return `${formatBytes(container.memoryUsageBytes)} / ${formatBytes(container.memoryLimitBytes)}`
}

export function HealthyTerminalPanel({
  runningSessions
}: HealthyTerminalPanelProps): React.JSX.Element {
  const [snapshot, setSnapshot] = useState<HealthSnapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sortKey, setSortKey] = useState<'cpu' | 'memory'>('cpu')
  const [pendingContainerId, setPendingContainerId] = useState<string | null>(null)
  const [pendingLocalServiceKey, setPendingLocalServiceKey] = useState<string | null>(null)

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

  const refresh = useCallback((): void => {
    void window.api.system
      .getHealthSnapshot({ pixelTerminals })
      .then((nextSnapshot) => {
        setSnapshot(nextSnapshot)
        setError(null)
      })
      .catch((refreshError: unknown) => {
        setError(refreshError instanceof Error ? refreshError.message : 'Health snapshot failed.')
      })
  }, [pixelTerminals])

  useEffect(() => {
    refresh()
    const interval = window.setInterval(refresh, 3500)
    return () => window.clearInterval(interval)
  }, [refresh])

  const sortedProcesses = useMemo(() => {
    const processes = snapshot?.processes ?? []
    return [...processes].sort((a, b) =>
      sortKey === 'cpu' ? b.cpuPercent - a.cpuPercent : b.memoryPercent - a.memoryPercent
    )
  }, [snapshot?.processes, sortKey])

  const runDockerAction = useCallback(
    async (container: HealthDockerContainer, action: DockerActionRequest['action']) => {
      const label = `${action} ${container.name}`
      if (!window.confirm(`Confirm ${label}? Pixel will ask Docker to ${action} this container.`)) {
        return
      }

      setPendingContainerId(container.id)
      try {
        const result = await window.api.system.dockerAction({
          action,
          containerId: container.id
        })
        if (!result.ok) {
          window.alert(`Docker action failed: ${result.reason}`)
        }
        refresh()
      } finally {
        setPendingContainerId(null)
      }
    },
    [refresh]
  )

  const stopLocalService = useCallback(
    async (service: HealthSnapshot['localServices'][number]) => {
      if (service.pid === undefined) return

      const key = `${service.pid}:${service.port}`
      const request: StopLocalServiceRequest = {
        pid: service.pid,
        port: service.port
      }

      if (
        !window.confirm(
          `Confirm stop ${service.name}? Pixel will try to terminate the process listening on port ${service.port}.`
        )
      ) {
        return
      }

      setPendingLocalServiceKey(key)
      try {
        const result = await window.api.system.stopLocalService(request)
        if (!result.ok) {
          window.alert(`Stop failed: ${result.reason}`)
        }
        refresh()
      } finally {
        setPendingLocalServiceKey((current) => (current === key ? null : current))
      }
    },
    [refresh]
  )

  return (
    <section className="healthy-terminal-panel" aria-label="Healthy Terminal">
      <header className="healthy-header">
        <div>
          <span className="eyebrow">Machine health</span>
          <h1>Healthy Monitor</h1>
          <p>Live OS and Docker signals for long Pixel agent sessions.</p>
        </div>
        <div className={`health-status health-status--${snapshot?.connection.status ?? 'offline'}`}>
          <span />
          {snapshot?.connection.status ?? 'offline'}
        </div>
      </header>

      {error ? <div className="health-alert health-alert--critical">{error}</div> : null}

      <div className="health-grid">
        <section className="health-card health-card--snapshot">
          <h2>System Snapshot</h2>
          <div className="health-meter-grid">
            <Meter label="CPU" value={snapshot?.cpuPercent ?? 0} />
            <Meter label="Memory" value={snapshot?.memory.usedPercent ?? 0} />
            <Meter
              label={`Disk ${snapshot?.disk.mount ?? ''}`}
              value={snapshot?.disk.usedPercent ?? 0}
            />
          </div>
          <div className="health-snapshot-meta">
            <span>
              Memory {formatBytes(snapshot?.memory.usedBytes)} /{' '}
              {formatBytes(snapshot?.memory.totalBytes)}
            </span>
            <span>Disk free {formatBytes(snapshot?.disk.availableBytes)}</span>
          </div>
        </section>

        <section className="health-card">
          <h2>Optimization</h2>
          <div className="health-guidance-list">
            {(snapshot?.guidance ?? []).map((item) => (
              <article
                key={item.id}
                className={`health-guidance health-guidance--${item.severity}`}
              >
                <strong>{item.title}</strong>
                <p>{item.message}</p>
              </article>
            ))}
          </div>
        </section>
      </div>

      <div className="health-grid health-grid--wide">
        <section className="health-card">
          <div className="health-card-header">
            <h2>Signals & Alerts</h2>
            <button className="secondary-button" type="button" onClick={refresh}>
              Refresh
            </button>
          </div>
          <div className="health-signal-list">
            {(snapshot?.signals ?? []).length === 0 ? (
              <p className="health-empty">No recent pressure signals.</p>
            ) : (
              snapshot?.signals.map((signal) => (
                <article
                  key={signal.id}
                  className={`health-signal health-signal--${signal.severity}`}
                >
                  <span>{new Date(signal.createdAt).toLocaleTimeString()}</span>
                  <strong>{signal.message}</strong>
                  {signal.pid ? <small>PID {signal.pid}</small> : null}
                </article>
              ))
            )}
          </div>
        </section>

        <section className="health-card">
          <div className="health-card-header">
            <h2>Top Processes</h2>
            <div className="health-segmented" role="group" aria-label="Sort processes">
              <button
                type="button"
                className={sortKey === 'cpu' ? 'active' : ''}
                onClick={() => setSortKey('cpu')}
              >
                CPU
              </button>
              <button
                type="button"
                className={sortKey === 'memory' ? 'active' : ''}
                onClick={() => setSortKey('memory')}
              >
                Memory
              </button>
            </div>
          </div>
          <div className="health-table-wrap">
            <table className="health-table">
              <thead>
                <tr>
                  <th>Process</th>
                  <th>PID</th>
                  <th>CPU</th>
                  <th>Mem</th>
                </tr>
              </thead>
              <tbody>
                {sortedProcesses.map((processInfo) => (
                  <tr key={processInfo.pid}>
                    <td>
                      <strong>{processInfo.name}</strong>
                      {processInfo.pixelTerminal ? (
                        <span className="health-pill">Pixel: {processInfo.pixelSessionName}</span>
                      ) : null}
                    </td>
                    <td>{processInfo.pid}</td>
                    <td>{processInfo.cpuPercent.toFixed(1)}%</td>
                    <td>{processInfo.memoryPercent.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section className="health-card health-docker">
        <div className="health-card-header">
          <div>
            <h2>Services & Containers</h2>
            <p>
              {snapshot?.docker.status === 'unavailable'
                ? snapshot.docker.message
                : 'Containers and resource hints.'}
            </p>
          </div>
        </div>
        {(snapshot?.localServices ?? []).length === 0 ? (
          <div className="health-empty health-empty--docker">No local TCP services detected.</div>
        ) : (
          <div className="health-container-list health-container-list--local">
            {snapshot?.localServices.map((service) => (
              <article
                key={`${service.pid ?? service.name}-${service.address}-${service.port}`}
                className="health-container health-container--local"
              >
                <div>
                  <strong>{service.name}</strong>
                  <span>{service.command ?? 'Local process'}</span>
                </div>
                <div className="health-container-stats">
                  <span>local</span>
                  <span>{service.protocol.toUpperCase()}</span>
                  <span>{service.address}</span>
                  <span>:{service.port}</span>
                  <span>{service.pid ? `PID ${service.pid}` : 'PID --'}</span>
                </div>
                <div className="health-container-actions">
                  {service.pid ? (
                    <button
                      type="button"
                      disabled={pendingLocalServiceKey === `${service.pid}:${service.port}`}
                      onClick={() => void stopLocalService(service)}
                    >
                      Stop
                    </button>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
        {snapshot?.docker.status === 'unavailable' ? (
          <div className="health-empty health-empty--docker">
            Docker is unavailable. Start Docker Desktop or the Docker daemon to see containers here.
          </div>
        ) : (snapshot?.docker.containers ?? []).length === 0 ? (
          <div className="health-empty health-empty--docker">No containers found.</div>
        ) : (
          <div className="health-container-list">
            {snapshot?.docker.containers.map((container) => (
              <article key={container.id} className="health-container">
                <div>
                  <strong>{container.name}</strong>
                  <span>{container.image}</span>
                </div>
                <div className="health-container-stats">
                  <span>{container.state}</span>
                  <span>CPU {container.cpuPercent?.toFixed(1) ?? '--'}%</span>
                  <span>Mem {container.memoryPercent?.toFixed(1) ?? '--'}%</span>
                  <span>{containerMemory(container)}</span>
                  <span>{container.ports}</span>
                </div>
                <div className="health-container-actions">
                  {container.state === 'running' ? (
                    <>
                      <button
                        type="button"
                        disabled={pendingContainerId === container.id}
                        onClick={() => void runDockerAction(container, 'stop')}
                      >
                        Stop
                      </button>
                      <button
                        type="button"
                        disabled={pendingContainerId === container.id}
                        onClick={() => void runDockerAction(container, 'restart')}
                      >
                        Restart
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={pendingContainerId === container.id}
                      onClick={() => void runDockerAction(container, 'start')}
                    >
                      Start
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </section>
  )
}
