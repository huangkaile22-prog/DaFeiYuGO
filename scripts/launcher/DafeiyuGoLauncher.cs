using System;
using System.Diagnostics;
using System.IO;
using System.Text;

[assembly: System.Reflection.AssemblyVersion("0.8.2.0")]
[assembly: System.Reflection.AssemblyFileVersion("0.8.2.0")]

// 大肥鱼GO 免安装版启动器（WinExe，无控制台窗口）。
// 作用：清除 ELECTRON_RUN_AS_NODE 等环境变量后启动同目录的 *-core.exe，
// 这样即使从注入了 ELECTRON_RUN_AS_NODE=1 的终端/工具中双击，也能正常以 Electron GUI 启动。
// 由 scripts/build-launcher.ps1 编译为 大肥鱼GO.exe，源码保持纯 ASCII。
class DafeiyuGoLauncher
{
    [STAThread]
    static int Main(string[] args)
    {
        try
        {
            string dir = AppDomain.CurrentDomain.BaseDirectory;
            string[] cores = Directory.GetFiles(dir, "*-core.exe");
            if (cores.Length == 0)
            {
                ShowError("DafeiYuGO core executable was not found.\r\n\r\nPlease extract the WHOLE portable folder or ZIP, keep all files together, then run again.");
                return 1;
            }
            ProcessStartInfo psi = new ProcessStartInfo();
            psi.FileName = cores[0];
            psi.WorkingDirectory = dir;
            psi.UseShellExecute = false;
            psi.Arguments = JoinArgs(args);
            try { psi.EnvironmentVariables.Remove("ELECTRON_RUN_AS_NODE"); } catch { }
            Environment.SetEnvironmentVariable("ELECTRON_RUN_AS_NODE", null, EnvironmentVariableTarget.Process);
            Process.Start(psi);
            return 0;
        }
        catch (Exception ex)
        {
            try
            {
                ShowError("Failed to start DaFeiYuGO.\r\n\r\n" + ex.Message + "\r\n\r\nPlease extract the whole folder and keep 大肥鱼GO.exe together with the *-core.exe file and resources folder.");
            }
            catch { }
            return 1;
        }
    }

    static void ShowError(string text)
    {
        try
        {
            System.Windows.Forms.MessageBox.Show(text, "大肥鱼GO", System.Windows.Forms.MessageBoxButtons.OK, System.Windows.Forms.MessageBoxIcon.Error);
        }
        catch { }
    }

    static string JoinArgs(string[] args)
    {
        if (args == null || args.Length == 0) return "";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < args.Length; i++)
        {
            if (i > 0) sb.Append(' ');
            sb.Append(Quote(args[i]));
        }
        return sb.ToString();
    }

    static string Quote(string s)
    {
        if (s == null) s = "";
        if (s.Length == 0) return "\"\"";
        bool need = false;
        foreach (char c in s)
        {
            if (c == ' ' || c == '\t' || c == '\n' || c == '\v' || c == '"') { need = true; break; }
        }
        if (!need) return s;
        StringBuilder sb = new StringBuilder();
        sb.Append('"');
        int backslashes = 0;
        foreach (char c in s)
        {
            if (c == '\\')
            {
                backslashes++;
            }
            else if (c == '"')
            {
                sb.Append('\\', backslashes * 2 + 1);
                sb.Append('"');
                backslashes = 0;
            }
            else
            {
                if (backslashes > 0) { sb.Append('\\', backslashes); backslashes = 0; }
                sb.Append(c);
            }
        }
        if (backslashes > 0) sb.Append('\\', backslashes * 2);
        sb.Append('"');
        return sb.ToString();
    }
}
