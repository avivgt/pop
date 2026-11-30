import { POP_NAMESPACE } from '../constants';
import React, { useEffect, useState } from 'react';
import {
  PageSection,
  Title,
  Card,
  CardBody,
  Form,
  FormGroup,
  TextInput,
  Checkbox,
  Button,
  Alert,
  ActionGroup,
  FormSelect,
  FormSelectOption,
  FormHelperText,
  HelperText,
  HelperTextItem,
  Spinner,
} from '@patternfly/react-core';
import {
  useK8sWatchResource,
  k8sCreate,
} from '@openshift-console/dynamic-plugin-sdk';
import { ClusterLifecycleConfigModel, FleetShutdownModel, PlacementModel } from '../models';
import { ClusterLifecycleConfigResource, PlacementResource } from '../types';
import {
  boundPvcNames,
  pickDefaultPvcSelection,
  resolveSelectedPvcName,
  pvcSelectLabel,
  PvcLike,
  EXTERNAL_PVC_VALUE,
} from '../utils';

const NAMESPACE = POP_NAMESPACE;

const FleetShutdownCreate: React.FC = () => {
  const [placementRef, setPlacementRef] = useState('');
  const [pvcSelection, setPvcSelection] = useState('');
  const [externalPvcName, setExternalPvcName] = useState('');
  const [pvcTouched, setPvcTouched] = useState(false);
  const [reason, setReason] = useState('');
  const [dryRun, setDryRun] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [placements, placementsLoaded] = useK8sWatchResource<PlacementResource[]>({
    groupVersionKind: {
      group: PlacementModel.apiGroup,
      version: PlacementModel.apiVersion,
      kind: PlacementModel.kind,
    },
    namespace: NAMESPACE,
    isList: true,
    namespaced: true,
  });

  const [pvcs, pvcsLoaded] = useK8sWatchResource<PvcLike[]>({
    groupVersionKind: { version: 'v1', kind: 'PersistentVolumeClaim' },
    namespace: NAMESPACE,
    isList: true,
    namespaced: true,
  });

  const [config] = useK8sWatchResource<ClusterLifecycleConfigResource>({
    groupVersionKind: {
      group: ClusterLifecycleConfigModel.apiGroup,
      version: ClusterLifecycleConfigModel.apiVersion,
      kind: ClusterLifecycleConfigModel.kind,
    },
    namespace: NAMESPACE,
    name: 'default',
    namespaced: true,
  });

  const configuredPvc = config?.spec?.backup?.storage?.pvcName;
  const boundNames = React.useMemo(() => boundPvcNames(pvcs), [pvcs]);

  const pvcName = resolveSelectedPvcName(pvcSelection, externalPvcName);

  useEffect(() => {
    if (!pvcsLoaded || pvcTouched) {
      return;
    }
    const next = pickDefaultPvcSelection(boundNames, configuredPvc);
    if (next.selection !== pvcSelection) {
      setPvcSelection(next.selection);
    }
    if (next.selection === EXTERNAL_PVC_VALUE && next.externalName !== externalPvcName) {
      setExternalPvcName(next.externalName);
    }
  }, [pvcsLoaded, pvcTouched, boundNames, configuredPvc, pvcSelection, externalPvcName]);

  const handleSubmit = async () => {
    if (!placementRef || !pvcName) {
      setError('Placement and a backup PVC name are required.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const name = `fleet-shutdown-${Date.now()}`;
      await k8sCreate({
        model: FleetShutdownModel,
        data: {
          apiVersion: `${FleetShutdownModel.apiGroup}/${FleetShutdownModel.apiVersion}`,
          kind: FleetShutdownModel.kind,
          metadata: { name, namespace: NAMESPACE },
          spec: {
            placementRef,
            pvcName,
            reason: reason || undefined,
            dryRun,
          },
        },
      });
      window.location.href = '/multicloud/fleet-operations/shutdowns';
    } catch (err) {
      setError((err as Error)?.message || 'Failed to create FleetShutdown');
      setCreating(false);
    }
  };

  return (
    <>
      <PageSection variant="default">
        <Title headingLevel="h1">Create Fleet Shutdown</Title>
      </PageSection>
      <PageSection>
        {!dryRun && (
          <Alert
            variant="danger"
            isInline
            title="This will shut down real clusters"
            style={{ marginBottom: 16 }}
          >
            Dry-run is disabled. Submitting will initiate a real shutdown of all selected managed clusters.
          </Alert>
        )}
        {error && (
          <Alert variant="warning" isInline title="Error" style={{ marginBottom: 16 }}>
            {error}
          </Alert>
        )}
        <Card>
          <CardBody>
            <Form>
              <FormGroup label="Placement" isRequired fieldId="placement-ref">
                {!placementsLoaded ? (
                  <Spinner size="md" />
                ) : (
                  <FormSelect
                    id="placement-ref"
                    value={placementRef}
                    onChange={(_event, value) => setPlacementRef(value)}
                  >
                    <FormSelectOption value="" label="Select a Placement..." isDisabled />
                    {(placements || []).map((p) => (
                      <FormSelectOption
                        key={p.metadata?.name}
                        value={p.metadata?.name || ''}
                        label={`${p.metadata?.name} (${p.status?.numberOfSelectedClusters ?? 0} clusters)`}
                      />
                    ))}
                  </FormSelect>
                )}
              </FormGroup>
              <FormGroup label="Backup PVC" isRequired fieldId="pvc-name">
                {!pvcsLoaded ? (
                  <Spinner size="md" />
                ) : (
                  <FormSelect
                    id="pvc-name"
                    value={pvcSelection}
                    onChange={(_event, value) => {
                      setPvcTouched(true);
                      setPvcSelection(value);
                    }}
                  >
                    <FormSelectOption value="" label="Select a PVC..." isDisabled />
                    {(pvcs || [])
                      .slice()
                      .sort((a, b) =>
                        (a.metadata?.name || '').localeCompare(b.metadata?.name || ''),
                      )
                      .map((pvc) => {
                        const name = pvc.metadata?.name || '';
                        const bound = pvc.status?.phase === 'Bound';
                        return (
                          <FormSelectOption
                            key={name}
                            value={name}
                            label={`${pvcSelectLabel(pvc, configuredPvc)} (this hub)`}
                            isDisabled={!bound}
                          />
                        );
                      })}
                    <FormSelectOption
                      value={EXTERNAL_PVC_VALUE}
                      label="External PVC (on selected clusters)..."
                    />
                  </FormSelect>
                )}
                {pvcSelection === EXTERNAL_PVC_VALUE && (
                  <TextInput
                    id="external-pvc-name"
                    value={externalPvcName}
                    onChange={(_event, value) => {
                      setPvcTouched(true);
                      setExternalPvcName(value);
                    }}
                    placeholder="PVC name in pop-system on each selected cluster"
                    style={{ marginTop: 8 }}
                  />
                )}
                <FormHelperText>
                  <HelperText>
                    <HelperTextItem>
                      This name is applied on each selected cluster. Hub PVCs are listed for
                      convenience; choose External PVC when the volume lives only on the
                      managed clusters.
                    </HelperTextItem>
                  </HelperText>
                </FormHelperText>
              </FormGroup>
              <FormGroup label="Reason" fieldId="reason">
                <TextInput
                  id="reason"
                  value={reason}
                  onChange={(_event, value) => setReason(value)}
                  placeholder="Maintenance, power outage, etc."
                />
              </FormGroup>
              <FormGroup fieldId="dry-run">
                <Checkbox
                  id="dry-run"
                  label="Dry Run (simulate without actual shutdown)"
                  isChecked={dryRun}
                  onChange={(_event, checked) => setDryRun(checked)}
                />
              </FormGroup>
              <ActionGroup>
                <Button
                  variant={dryRun ? 'primary' : 'danger'}
                  onClick={handleSubmit}
                  isDisabled={creating || !placementRef || !pvcName}
                  isLoading={creating}
                >
                  {dryRun ? 'Create (Dry Run)' : 'Create Fleet Shutdown'}
                </Button>
                <Button variant="link" component="a" href="/multicloud/fleet-operations/shutdowns">
                  Cancel
                </Button>
              </ActionGroup>
            </Form>
          </CardBody>
        </Card>
      </PageSection>
    </>
  );
};

export default FleetShutdownCreate;
