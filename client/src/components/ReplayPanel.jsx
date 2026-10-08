import { useCallback, useEffect, useState } from 'react'
import api from '../services/api'

function ReplayPanel({ sessionId, ownSessionId }) {
  const [timeline, setTimeline] = useState([])
  const [currentIndex, setCurrentIndex] = useState(-1)
  const [isPlaying, setIsPlaying] = useState(false)
  const [loading, setLoading] = useState(true)

  const loadReplay = useCallback(async () => {
    setLoading(true)

    try {
      const query =
        sessionId && sessionId !== ownSessionId
          ? '?sessionId=' + encodeURIComponent(sessionId)
          : ''
      const response = await api.get('/api/replay' + query)
      setTimeline(response.data.timeline)
      setCurrentIndex(-1)
    } finally {
      setLoading(false)
    }
  }, [ownSessionId, sessionId])

  useEffect(() => {
    if (!sessionId) return

    const timer = window.setTimeout(() => {
      loadReplay()
    }, 0)

    return () => window.clearTimeout(timer)
  }, [sessionId, loadReplay])

  useEffect(() => {
    if (!isPlaying) return
    if (currentIndex >= timeline.length - 1) {
      const timer = window.setTimeout(() => {
        setIsPlaying(false)
      }, 0)

      return () => window.clearTimeout(timer)
    }

    const timer = window.setTimeout(() => {
      setCurrentIndex((index) => index + 1)
    }, 900)

    return () => window.clearTimeout(timer)
  }, [isPlaying, currentIndex, timeline.length])

  const visibleItem = currentIndex >= 0 ? timeline[currentIndex] : null

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-purple-400">
            Attack replay
          </p>
          <h2 className="mt-1 text-2xl font-semibold">Session timeline</h2>
          <p className="mt-1 text-sm text-slate-500">
            Step through captured activity, detections, risk and policy changes
            for session{' '}
            <span className="text-slate-300">{sessionId?.slice(0, 8)}…</span>.
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setIsPlaying((playing) => !playing)}
            disabled={!timeline.length}
            className="rounded-lg bg-purple-600 px-4 py-2 text-sm font-semibold hover:bg-purple-700 disabled:opacity-50"
          >
            {isPlaying ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            onClick={loadReplay}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800"
          >
            Reload
          </button>
        </div>
      </div>

      {loading ? (
        <p className="mt-8 text-sm text-slate-500">Loading replay...</p>
      ) : (
        <>
          <div className="mt-6 h-2 overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-purple-500 transition-all"
              style={{
                width: timeline.length
                  ? `${((currentIndex + 1) / timeline.length) * 100}%`
                  : '0%',
              }}
            />
          </div>

          <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
            <span>
              Step {Math.max(currentIndex + 1, 0)} / {timeline.length}
            </span>
            <span>{visibleItem?.kind || 'Ready'}</span>
          </div>

          {visibleItem ? (
            <div className="mt-6 rounded-xl border border-purple-900/50 bg-slate-950 p-5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-xs uppercase tracking-wide text-purple-400">
                    {visibleItem.kind}
                  </p>
                  <h3 className="mt-1 text-lg font-semibold text-white">
                    {visibleItem.title}
                  </h3>
                </div>
                <time className="text-xs text-slate-500">
                  {new Date(visibleItem.timestamp).toLocaleString()}
                </time>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                {visibleItem.type && (
                  <Info label="Type" value={visibleItem.type} />
                )}
                {visibleItem.source && (
                  <Info label="Source" value={visibleItem.source} />
                )}
                {visibleItem.riskImpact !== undefined && (
                  <Info
                    label="Risk impact"
                    value={`+${visibleItem.riskImpact}`}
                  />
                )}
              </div>

              <pre className="mt-4 overflow-auto rounded-lg border border-slate-800 bg-slate-900 p-4 text-xs text-slate-400">
                {JSON.stringify(visibleItem.details || {}, null, 2)}
              </pre>
            </div>
          ) : (
            <p className="mt-8 text-sm text-slate-500">
              Press Play to start the session replay.
            </p>
          )}

          <div className="mt-6 max-h-64 space-y-2 overflow-y-auto">
            {timeline.map((item, index) => (
              <button
                key={item.replayId}
                type="button"
                onClick={() => {
                  setCurrentIndex(index)
                  setIsPlaying(false)
                }}
                className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-sm transition ${
                  index === currentIndex
                    ? 'border-purple-700 bg-purple-950/30'
                    : 'border-slate-800 bg-slate-950 hover:border-slate-700'
                }`}
              >
                <span className="truncate text-slate-300">{item.title}</span>
                <span className="ml-3 text-xs text-slate-500">{item.kind}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  )
}

function Info({ label, value }) {
  return (
    <div>
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-1 text-sm text-slate-200">{value}</p>
    </div>
  )
}

export default ReplayPanel
