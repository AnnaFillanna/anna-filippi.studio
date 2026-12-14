#!/usr/bin/env python3
"""Fail closed if GitHub environment protection cannot be verified; never print tokens."""
import json
import os
import re
import sys
from urllib.request import Request, urlopen
from urllib.error import HTTPError


def verify(environment, policies, head, expected, approvals):
    rules = environment.get('protection_rules', [])
    reviewers = [r for r in rules if r.get('type') == 'required_reviewers']
    if len(reviewers) != 1 or not reviewers[0].get('reviewers'):
        raise ValueError('Required production review is missing')
    allowed = {r.get('reviewer', {}).get('id') for r in reviewers[0]['reviewers'] if r.get('type') == 'User'} - {None}
    if not environment.get('id') or not any(a.get('state') == 'approved' and
        a.get('user', {}).get('id') in allowed and
        any(e.get('id') == environment['id'] for e in a.get('environments', [])) for a in approvals):
        raise ValueError('No explicit approval by a configured production reviewer in this run')
    policy = environment.get('deployment_branch_policy') or {}
    if policy.get('custom_branch_policies') is not True or policy.get('protected_branches') is not False:
        raise ValueError('Explicit main-only environment policy required')
    branches = policies.get('branch_policies', [])
    if policies.get('total_count') != 1 or len(branches) != 1 or branches[0].get('name') != 'main' or branches[0].get('type') != 'branch':
        raise ValueError('Production environment must allow only the main branch')
    if head.get('object', {}).get('sha') != expected:
        raise ValueError('Stale release: main has advanced')


def main():
    staging = sys.argv[1:] == ['--staging']
    if sys.argv[1:] and not staging:
        raise ValueError('Unexpected mode')
    ref = os.environ.get('GITHUB_REF')
    if os.environ.get('GITHUB_REPOSITORY') != 'AnnaFillanna/anna-filippi.studio' or ref not in (['refs/heads/main','refs/heads/migration/hetzner-node'] if staging else ['refs/heads/main']):
        raise ValueError('Unexpected repository or branch')
    if not staging and (os.environ.get('GITHUB_EVENT_NAME') != 'workflow_dispatch' or os.environ.get('GITHUB_RUN_ATTEMPT') != '1'):
        raise ValueError('Use a fresh manually dispatched run, not a rerun')
    run = os.environ.get('GITHUB_RUN_ID', '')
    if not run.isdigit():
        raise ValueError('Missing workflow run')
    sha = os.environ.get('GITHUB_SHA', '')
    if not re.fullmatch('[a-f0-9]{40}', sha):
        raise ValueError('Missing release commit')
    token = os.environ.get('GH_TOKEN', '')
    if not token:
        raise ValueError('Missing GitHub access for protection verification')
    base = 'https://api.github.com/repos/AnnaFillanna/anna-filippi.studio/'
    def get(path):
        request = Request(base + path, headers={'Authorization': 'Bearer ' + token,
            'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28'})
        with urlopen(request, timeout=20) as response:
            return json.load(response)
    if staging:
        if get('git/ref/'+ref.removeprefix('refs/')).get('object',{}).get('sha') != sha:
            raise ValueError('Stale staging release')
        print('Staging commit is still the branch head.')
        return
    verify(get('environments/hetzner-production'),
           get('environments/hetzner-production/deployment-branch-policies'),
           get('git/ref/heads/main'), sha, get('actions/runs/'+run+'/approvals'))
    print('Explicit review, main-only environment and release SHA verified.')


if __name__ == '__main__':
    try:
        main()
    except HTTPError as error:
        print(f'Production blocked: GitHub verification returned HTTP {error.code}; check read permissions and environment configuration. No transfer.',file=sys.stderr)
        sys.exit(1)
    except ValueError as error:
        print(f'Deployment blocked: {error}. No transfer.',file=sys.stderr)
        sys.exit(1)
    except Exception:
        print('Production blocked: GitHub protection or current main could not be verified. No transfer.', file=sys.stderr)
        sys.exit(1)
