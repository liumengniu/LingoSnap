#!/usr/bin/env python3
"""
重写 git 历史（逐个 commit 重建，最稳妥）：
1) 移除所有 Co-authored-by / Co-Authored-By 尾注
2) 把所有提交的作者与提交者统一为仓库主人

做法：从最早的提交开始，逐个用 git commit-tree 重建，
每个 commit 的 tree 直接复用原提交的 tree，parent 指向已重建的前一个提交。
这样不改动任何文件内容，只改作者信息与提交信息。
"""
import re
import subprocess
import sys

AUTHOR_NAME = "liumengniu"
AUTHOR_EMAIL = "15111205994@163.com"

COAUTHOR_RE = re.compile(r"^Co-[Aa]uthored-[Bb]y:.*$", re.MULTILINE)


def git(*args, **kwargs):
    return subprocess.run(
        ["git", *args],
        check=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        **kwargs,
    )


def main():
    # 按拓扑顺序（最早在前）列出 main 分支上的提交
    raw = git("rev-list", "--reverse", "--first-parent", "main").stdout.decode()
    commits = raw.split()

    if not commits:
        sys.exit("no commits found")

    # 备份原 main
    git("branch", "backup-before-rewrite")
    print("[rewrite] backup branch: backup-before-rewrite")

    new_parent = None
    for old in commits:
        tree = git("rev-parse", f"{old}^{{tree}}").stdout.decode().strip()
        msg = git("log", "-1", "--format=%B", old).stdout.decode("utf-8", "replace")

        # 去掉 co-author 尾注，以及其后的空行
        msg = COAUTHOR_RE.sub("", msg)
        msg = re.sub(r"\n{3,}", "\n\n", msg).strip() + "\n"

        args = ["commit-tree", tree]
        if new_parent:
            args += ["-p", new_parent]
        args += [
            "--author",
            f"{AUTHOR_NAME} <{AUTHOR_EMAIL}>",
        ]

        env = {
            "GIT_AUTHOR_NAME": AUTHOR_NAME,
            "GIT_AUTHOR_EMAIL": AUTHOR_EMAIL,
            "GIT_COMMITTER_NAME": AUTHOR_NAME,
            "GIT_COMMITTER_EMAIL": AUTHOR_EMAIL,
            "GIT_COMMITTER_DATE": git(
                "log", "-1", "--format=%cD", old
            ).stdout.decode().strip(),
            "GIT_AUTHOR_DATE": git(
                "log", "-1", "--format=%aD", old
            ).stdout.decode().strip(),
        }

        res = subprocess.run(
            ["git", *args],
            input=msg.encode("utf-8"),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            env={**__import__("os").environ, **env},
        )
        if res.returncode != 0:
            sys.stderr.write(res.stderr.decode("utf-8", "replace"))
            sys.exit(1)

        new_parent = res.stdout.decode().strip()
        print(f"[rewrite] {old[:7]} -> {new_parent[:7]}  {msg.splitlines()[0]}")

    git("update-ref", "refs/heads/main", new_parent)
    print(f"[rewrite] main now at {new_parent}")


if __name__ == "__main__":
    main()
