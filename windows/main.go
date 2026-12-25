package main

import (
	"bytes"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"time"
)

//go:embed assets/index.html
var embeddedHTML []byte

type selfTestReport struct {
	App            string `json:"app"`
	Version        string `json:"version"`
	OS             string `json:"os"`
	Arch           string `json:"arch"`
	URL            string `json:"url"`
	HTTPStatus     int    `json:"httpStatus"`
	ContentType    string `json:"contentType"`
	EmbeddedBytes  int    `json:"embeddedBytes"`
	ServedBytes    int    `json:"servedBytes"`
	SHA256Match    bool   `json:"sha256Match"`
	ContainsArabic bool   `json:"containsArabic"`
	ContainsRules  bool   `json:"containsRules"`
	ContainsEngine bool   `json:"containsEngine"`
	TimestampUTC   string `json:"timestampUtc"`
}

func makeHandler() http.Handler {
	mux := http.NewServeMux()
	serveApp := func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(embeddedHTML)
	}
	mux.HandleFunc("/", serveApp)
	mux.HandleFunc("/index.html", serveApp)
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_, _ = w.Write([]byte(`{"status":"ok","app":"solar-expert-system","version":"1.0.0"}`))
	})
	return mux
}

func openStandaloneWindow(url string) {
	switch runtime.GOOS {
	case "windows":
		// تفضيل فتح التطبيق في نافذة مستقلة (App Mode) عبر Edge أو Chrome إن توفرا
		candidates := []string{
			filepath.Join(os.Getenv("ProgramFiles(x86)"), "Microsoft", "Edge", "Application", "msedge.exe"),
			filepath.Join(os.Getenv("ProgramFiles"), "Microsoft", "Edge", "Application", "msedge.exe"),
			filepath.Join(os.Getenv("ProgramFiles"), "Google", "Chrome", "Application", "chrome.exe"),
			filepath.Join(os.Getenv("LocalAppData"), "Google", "Chrome", "Application", "chrome.exe"),
		}
		for _, bin := range candidates {
			if bin == "" {
				continue
			}
			if _, err := os.Stat(bin); err == nil {
				cmd := exec.Command(bin, "--app="+url, "--window-size=1280,860")
				if err := cmd.Start(); err == nil {
					return
				}
			}
		}
		// بديل قياسي يفتح المتصفح الافتراضي في ويندوز
		_ = exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
	case "darwin":
		_ = exec.Command("open", url).Start()
	default:
		_ = exec.Command("xdg-open", url).Start()
	}
}

func runSelfTest(baseURL string, outPath string) error {
	client := &http.Client{Timeout: 5 * time.Second}
	resp, err := client.Get(baseURL + "/")
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return err
	}
	hEmb := sha256.Sum256(embeddedHTML)
	hSrv := sha256.Sum256(body)
	text := string(body)

	report := selfTestReport{
		App:            "solar-expert-system",
		Version:        "1.0.0",
		OS:             runtime.GOOS,
		Arch:           runtime.GOARCH,
		URL:            baseURL,
		HTTPStatus:     resp.StatusCode,
		ContentType:    resp.Header.Get("Content-Type"),
		EmbeddedBytes:  len(embeddedHTML),
		ServedBytes:    len(body),
		SHA256Match:    bytes.Equal(hEmb[:], hSrv[:]),
		ContainsArabic: strings.Contains(text, "النظام الخبير لتصميم منظومة الطاقة الشمسية المنزلية"),
		ContainsRules:  strings.Contains(text, "KNOWLEDGE_BASE_RULES") && strings.Contains(text, "R01") && strings.Contains(text, "R68"),
		ContainsEngine: strings.Contains(text, "runExpertSystem") && strings.Contains(text, "WorkingMemory"),
		TimestampUTC:   time.Now().UTC().Format(time.RFC3339),
	}

	raw, _ := json.MarshalIndent(report, "", "  ")
	if outPath != "" {
		if err := os.WriteFile(outPath, raw, 0644); err != nil {
			return err
		}
	} else {
		fmt.Println(string(raw))
		fmt.Fprintf(os.Stderr, "embedded_sha256=%s\n", hex.EncodeToString(hEmb[:]))
	}

	if resp.StatusCode != 200 || !report.SHA256Match || !report.ContainsArabic || !report.ContainsRules || !report.ContainsEngine {
		return fmt.Errorf("self-test failed validation: status=%d match=%v arabic=%v rules=%v engine=%v",
			resp.StatusCode, report.SHA256Match, report.ContainsArabic, report.ContainsRules, report.ContainsEngine)
	}
	return nil
}

func main() {
	port := flag.Int("port", 0, "local HTTP port (0 = auto free port)")
	noBrowser := flag.Bool("no-browser", false, "do not launch browser window")
	selfTest := flag.Bool("selftest", false, "run embedded HTTP self-test and exit")
	outFile := flag.String("out", "", "optional JSON report output path for --selftest")
	flag.Parse()

	addr := fmt.Sprintf("127.0.0.1:%d", *port)
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		if *outFile != "" {
			_ = os.WriteFile(*outFile, []byte("ERROR: "+err.Error()), 0644)
		}
		fmt.Fprintf(os.Stderr, "failed to listen on %s: %v\n", addr, err)
		os.Exit(1)
	}
	baseURL := "http://" + ln.Addr().String()

	srv := &http.Server{
		Handler:           makeHandler(),
		ReadHeaderTimeout: 5 * time.Second,
	}

	go func() {
		_ = srv.Serve(ln)
	}()

	if *selfTest {
		err := runSelfTest(baseURL, *outFile)
		_ = srv.Close()
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}

	if !*noBrowser {
		go func() {
			time.Sleep(150 * time.Millisecond)
			openStandaloneWindow(baseURL)
		}()
	}

	fmt.Printf("Solar Expert System running at %s (Press Ctrl+C to stop)\n", baseURL)

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, os.Interrupt, syscall.SIGTERM)
	<-sigCh
	_ = srv.Close()
}
