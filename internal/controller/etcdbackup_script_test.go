package controller

import (
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"

	popv1alpha1 "github.com/avivgt/pop/api/v1alpha1"
)

func backupCountCommand(t *testing.T) string {
	t.Helper()
	job := (&EtcdBackupReconciler{}).buildBackupJob(&popv1alpha1.EtcdBackup{
		ObjectMeta: metav1.ObjectMeta{Name: "script-test", Namespace: "pop-system"},
	}, "etcd-backup-script-test")
	script := job.Spec.Template.Spec.Containers[0].Args[0]
	m := regexp.MustCompile(`(?m)^BACKUP_COUNT=\$\((.+)\)$`).FindStringSubmatch(script)
	if m == nil {
		t.Fatal("backup script must assign BACKUP_COUNT from a command")
	}
	return m[1]
}

func runBackupCount(t *testing.T, root, cmd string) (string, error) {
	t.Helper()
	replaced := strings.ReplaceAll(cmd, "/backup", root)
	// Match the job script: set -euo pipefail then assign BACKUP_COUNT from the command.
	out, err := exec.Command("bash", "-c", "set -euo pipefail; BACKUP_COUNT=$("+replaced+"); printf '%s' \"$BACKUP_COUNT\"").CombinedOutput()
	return strings.TrimSpace(string(out)), err
}

func TestBackupScriptCountsZeroOnEmptyPVC(t *testing.T) {
	cmd := backupCountCommand(t)
	out, err := runBackupCount(t, t.TempDir(), cmd)
	if err != nil {
		t.Fatalf("empty PVC must not fail backup-count: %v\n%s", err, out)
	}
	if out != "0" {
		t.Fatalf("BACKUP_COUNT = %q, want 0", out)
	}
}

func TestBackupScriptCountsExistingDatedDirs(t *testing.T) {
	cmd := backupCountCommand(t)
	root := t.TempDir()
	if err := os.Mkdir(filepath.Join(root, "20261111-020000"), 0o755); err != nil {
		t.Fatal(err)
	}
	out, err := runBackupCount(t, root, cmd)
	if err != nil {
		t.Fatalf("counting existing backups failed: %v\n%s", err, out)
	}
	if out != "1" {
		t.Fatalf("BACKUP_COUNT = %q, want 1", out)
	}
}
