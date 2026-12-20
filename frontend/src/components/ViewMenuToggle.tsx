// Copyright 2026, University of Maryland, All Rights Reserved

interface ViewMenuToggleProps {
    label: string;
    isOpen: boolean;
    onToggle: () => void;
}

export const ViewMenuToggle = ({ label, isOpen, onToggle }: ViewMenuToggleProps) => (
    <li>
        <button
            className="dropdown-item fv-dropdown-item"
            aria-pressed={isOpen}
            onClick={onToggle}
        >
            <i className={`bi ${isOpen ? 'bi-check2' : 'bi-square'} me-1`} aria-hidden="true"></i>
            {label}
        </button>
    </li>
);
