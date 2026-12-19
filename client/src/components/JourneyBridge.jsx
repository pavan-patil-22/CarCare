function Wheel({ x, y }) {
    return (
        <g transform={`translate(${x} ${y})`}>
            <circle r="8" fill="var(--primary-dark)" />
            <circle r="5" fill="var(--background)" />
            <path className="journey-spokes" d="M-4 0h8M0-4v8" stroke="var(--accent-dark)" strokeWidth="2" />
            <circle r="2" fill="var(--primary)" />
        </g>
    );
}

function InspectorBike() {
    return (
        <svg viewBox="0 0 80 60" className="journey-bike" strokeLinejoin="round" strokeLinecap="round">
            <Wheel x={17} y={50} />
            <Wheel x={63} y={50} />
            <g fill="var(--primary)" stroke="var(--primary)" strokeWidth="3">
                <path d="M17 50h21l-13-14M63 50l-9-23h-6" fill="none" />
                <path d="M11 33h19l7 4 11-6h7l-8 14H30Z" />
                <path d="M51 43q7-10 19-5" fill="none" />
                <rect x="5" y="21" width="16" height="12" rx="2" fill="var(--accent)" />
                <path d="M10 27h6m-3-3v6" stroke="var(--background)" strokeWidth="2" />
                <path d="M30 32l13 4-7 13h6" fill="none" strokeWidth="6" />
                <path d="M25 31q1-9 10-16l6 4-6 13Z" fill="var(--primary-light)" />
                <path d="m36 20 7 8 10-1" fill="none" stroke="var(--accent-dark)" strokeWidth="4" />
                <circle cx="41" cy="10" r="8" fill="var(--accent-light)" />
                <path d="M33 10a8 8 0 0 1 16-2h-9v7h-5Z" />
                <path d="M43 10h6" strokeWidth="2" />
                <path d="M30 36h-9m21 3 5-3" stroke="var(--accent-light)" strokeWidth="2" />
                <path d="m56 29 5 4" stroke="var(--accent-dark)" strokeWidth="4" />
            </g>
        </svg>
    );
}

function ServiceVan() {
    return (
        <svg viewBox="0 0 86 54" className="journey-van" strokeLinejoin="round" strokeLinecap="round">
            <g stroke="var(--primary)" strokeWidth="3">
                <path d="M12 10V5m30 5V5M6 5h42" />
                <path d="M4 44V14q0-4 5-4h48q5 0 8 5l8 12 8 4v13Z" fill="var(--background-cream)" />
                <path d="M53 16h8l7 11H53Z" fill="var(--primary-light)" />
                <path d="M6 36h73" stroke="var(--accent)" />
                <path d="M8 41h69" strokeWidth="5" />
                <path d="M21 30l12-12m-12 0 12 12" strokeWidth="3.5" />
                <path d="M78 32h3" stroke="var(--accent-dark)" />
            </g>
            <Wheel x={19} y={44} />
            <Wheel x={66} y={44} />
        </svg>
    );
}

export function JourneyBridge({ vehicle, reverse }) {
    return (
        <span className="journey-bridge" aria-hidden="true">
            <svg className="journey-road" viewBox="0 0 160 48" preserveAspectRatio="none">
                <path pathLength="1" d={reverse ? "M0 24Q80 48 160 24" : "M0 24Q80 0 160 24"} />
            </svg>
            {vehicle && (
                <span className="journey-travel">
                    {vehicle === "bike" ? <InspectorBike /> : <ServiceVan />}
                </span>
            )}
        </span>
    );
}
