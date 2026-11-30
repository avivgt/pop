import {
  phaseToColor,
  phaseToIcon,
  formatTimestamp,
  formatAbsoluteTimestamp,
  boundPvcNames,
  pickDefaultPvcName,
  pickDefaultPvcSelection,
  resolveSelectedPvcName,
  pvcSelectLabel,
  PvcLike,
  EXTERNAL_PVC_VALUE,
} from './utils';

describe('phaseToColor', () => {
  it('returns green for completed phases', () => {
    expect(phaseToColor('Completed')).toBe('green');
    expect(phaseToColor('Complete')).toBe('green');
    expect(phaseToColor('Active')).toBe('green');
  });

  it('returns red for Failed', () => {
    expect(phaseToColor('Failed')).toBe('red');
  });

  it('returns blue for active operation phases', () => {
    expect(phaseToColor('Running')).toBe('blue');
    expect(phaseToColor('ShuttingDown')).toBe('blue');
    expect(phaseToColor('BackingUp')).toBe('blue');
    expect(phaseToColor('ApprovingCSRs')).toBe('blue');
    expect(phaseToColor('WaitingForControlPlane')).toBe('blue');
    expect(phaseToColor('WaitingForWorkers')).toBe('blue');
    expect(phaseToColor('VerifyingOperators')).toBe('blue');
  });

  it('returns orange for Suspended', () => {
    expect(phaseToColor('Suspended')).toBe('orange');
  });

  it('returns teal for Validating', () => {
    expect(phaseToColor('Validating')).toBe('teal');
  });

  it('returns grey for Pending and unknown phases', () => {
    expect(phaseToColor('Pending')).toBe('grey');
    expect(phaseToColor('SomeUnknownPhase')).toBe('grey');
  });
});

describe('phaseToIcon', () => {
  it('returns distinct icon types for each phase category', () => {
    const completed = phaseToIcon('Completed');
    const failed = phaseToIcon('Failed');
    const running = phaseToIcon('Running');
    const pending = phaseToIcon('Pending');

    expect(completed).not.toBe(failed);
    expect(running).not.toBe(pending);
    expect(failed).not.toBe(pending);
  });

  it('returns the same icon for all completed-family phases', () => {
    expect(phaseToIcon('Completed')).toBe(phaseToIcon('Complete'));
    expect(phaseToIcon('Complete')).toBe(phaseToIcon('Active'));
  });
});

describe('formatTimestamp', () => {
  it('returns dash for undefined input', () => {
    expect(formatTimestamp(undefined)).toBe('-');
  });

  it('returns dash for empty string', () => {
    expect(formatTimestamp('')).toBe('-');
  });

  it('returns dash for invalid date', () => {
    expect(formatTimestamp('not-a-date')).toBe('-');
  });

  it('returns relative time for recent timestamps', () => {
    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    expect(formatTimestamp(tenMinutesAgo)).toBe('10 minutes ago');
  });

  it('returns relative time for hours ago', () => {
    const threeHoursAgo = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
    expect(formatTimestamp(threeHoursAgo)).toBe('3 hours ago');
  });

  it('returns relative time for days ago', () => {
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    expect(formatTimestamp(twoDaysAgo)).toBe('2 days ago');
  });

  it('returns "a few seconds ago" for very recent timestamps', () => {
    const justNow = new Date(Date.now() - 5000).toISOString();
    expect(formatTimestamp(justNow)).toBe('a few seconds ago');
  });

  it('handles future timestamps', () => {
    const tenMinutesFromNow = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    expect(formatTimestamp(tenMinutesFromNow)).toBe('in 10 minutes');
  });

  it('returns singular form for 1 unit', () => {
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    expect(formatTimestamp(oneHourAgo)).toBe('1 hour ago');
  });
});

describe('boundPvcNames', () => {
  const pvc = (name: string, phase: string): PvcLike => ({
    metadata: { name },
    status: { phase },
  });

  it('returns only Bound PVC names, sorted', () => {
    expect(
      boundPvcNames([
        pvc('etcd-backup', 'Bound'),
        pvc('pending-one', 'Pending'),
        pvc('etcd-backup-storage', 'Bound'),
      ]),
    ).toEqual(['etcd-backup', 'etcd-backup-storage']);
  });

  it('returns an empty list when there are no Bound PVCs', () => {
    expect(boundPvcNames([pvc('pending-one', 'Pending')])).toEqual([]);
    expect(boundPvcNames(undefined)).toEqual([]);
  });
});

describe('pickDefaultPvcName', () => {
  it('prefers the configured cluster backup PVC when it is Bound', () => {
    expect(
      pickDefaultPvcName(['etcd-backup', 'etcd-backup-storage'], 'etcd-backup-storage'),
    ).toBe('etcd-backup-storage');
  });

  it('falls back to the first Bound PVC when the configured name is missing', () => {
    expect(pickDefaultPvcName(['etcd-backup', 'other'], 'etcd-backup-storage')).toBe(
      'etcd-backup',
    );
  });

  it('returns empty when nothing is Bound', () => {
    expect(pickDefaultPvcName([], 'etcd-backup-storage')).toBe('');
  });
});

describe('pickDefaultPvcSelection', () => {
  it('selects a Bound hub PVC when one is available', () => {
    expect(pickDefaultPvcSelection(['etcd-backup-storage'], 'etcd-backup-storage')).toEqual({
      selection: 'etcd-backup-storage',
      externalName: '',
    });
  });

  it('uses External when the configured PVC is not on this hub', () => {
    expect(pickDefaultPvcSelection([], 'spoke-etcd-backup')).toEqual({
      selection: EXTERNAL_PVC_VALUE,
      externalName: 'spoke-etcd-backup',
    });
  });

  it('uses External with an empty name when nothing is known', () => {
    expect(pickDefaultPvcSelection([], undefined)).toEqual({
      selection: EXTERNAL_PVC_VALUE,
      externalName: '',
    });
  });
});

describe('resolveSelectedPvcName', () => {
  it('returns the hub PVC name for a local selection', () => {
    expect(resolveSelectedPvcName('etcd-backup-storage', 'ignored')).toBe('etcd-backup-storage');
  });

  it('returns the typed name for External', () => {
    expect(resolveSelectedPvcName(EXTERNAL_PVC_VALUE, '  spoke-etcd-backup  ')).toBe(
      'spoke-etcd-backup',
    );
  });

  it('returns empty when External is selected with no name', () => {
    expect(resolveSelectedPvcName(EXTERNAL_PVC_VALUE, '   ')).toBe('');
  });
});

describe('pvcSelectLabel', () => {
  it('shows phase, size, and marks the configured cluster backup PVC', () => {
    const pvc: PvcLike = {
      metadata: { name: 'etcd-backup-storage' },
      status: { phase: 'Bound', capacity: { storage: '10Gi' } },
    };
    expect(pvcSelectLabel(pvc, 'etcd-backup-storage')).toBe(
      'etcd-backup-storage · Bound · 10Gi · cluster backup',
    );
  });

  it('does not mark a non-configured PVC', () => {
    const pvc: PvcLike = {
      metadata: { name: 'etcd-backup' },
      status: { phase: 'Bound', capacity: { storage: '15Gi' } },
    };
    expect(pvcSelectLabel(pvc, 'etcd-backup-storage')).toBe('etcd-backup · Bound · 15Gi');
  });
});

describe('formatAbsoluteTimestamp', () => {
  it('returns dash for undefined input', () => {
    expect(formatAbsoluteTimestamp(undefined)).toBe('-');
  });

  it('returns dash for invalid date', () => {
    expect(formatAbsoluteTimestamp('garbage')).toBe('-');
  });

  it('returns a locale string for valid timestamps', () => {
    const ts = '2026-01-15T10:30:00Z';
    const result = formatAbsoluteTimestamp(ts);
    expect(result).not.toBe('-');
    expect(result.length).toBeGreaterThan(0);
  });
});
