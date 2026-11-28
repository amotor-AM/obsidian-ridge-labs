#!/usr/bin/env python3
"""Apply the specific second-pass editorial decisions recorded in this script."""
import argparse
from html import escape
import importlib.util
import json
from pathlib import Path
import re
import sys

spec=importlib.util.spec_from_file_location('review',Path(__file__).with_name('review-hosted-blog.py'))
r=importlib.util.module_from_spec(spec);sys.modules[spec.name]=r;spec.loader.exec_module(r)

# Each decision is scoped to the original article and the paragraph's meaning.
# None purports to certify an entire app or prove absence of network activity.
RULES={
 'spaced-repetition-schedule': [('Paper and spreadsheets give full control', 'Paper cards can avoid a digital account. A spreadsheet’s sharing and storage depend on where you save it and which services you enable. An app can calculate due dates, but review its account, sync, export and history behavior before moving your cards.')],
 'apple-differential-privacy': [('NIST describes differential privacy', 'Differential privacy mathematically bounds how a defined change in an input dataset affects the distribution of an analysis result. The privacy unit, parameters, contribution limits and repeated releases matter. It is not a promise that nobody can identify a person from any source. See NIST SP 800-226 for how to evaluate a stated guarantee.'),('It never touches that content', 'A differential-privacy claim about an analytics collection does not describe every other app operation. Review personal-content processing, storage, sync and exports separately.')],
 'active-recall-methods': [('People often ask whether active recall suits students with ADHD', None)],
 'networking-app-privacy': [('The mechanism is consistent across most trackers', 'Tracking implementations differ. Check the app’s disclosed data types, SDKs, account links and permissions rather than assuming every tracker reads the same identifier or can access the same records.')],
 'local-processing-apps': [('Guides like Keep Apple Data Local', None)],
 'local-data-only-apps': [('The convenient path for any app builder', None)],
 'relationship-journal-privacy': [('On-device apps typically keep entries locally until you delete them', 'Retention depends on the app and its configured storage, sync and backup paths. Determine which copies exist and how each is removed instead of inferring retention from a local-processing label.'),('Set each permission, Location, Photos, Health', 'Review each permission category independently. Location may offer timing choices; Photos may offer selected-image access; Health permissions are organized by data type. Use the controls actually offered on your device.')],
 'privacy-for-students-iphone': [('a personal account keeps that information local', None),('No cloud upload of your audio or notes unless', None)],
 'no-cloud-ai-apps': [('Foundation Models or fall back to Private Cloud Compute', 'Apple’s current Foundation Models framework supports different model routes. Read the selected model’s availability and processing documentation; do not assume an automatic cloud fallback or a universal daily allowance. Private Cloud Compute is remote processing even when it has privacy protections.')],
 'shared-budgeting-privacy-iphone': [('the safest route is an app built on-device', 'For a shared household budget, check who can read and change records, where synchronization stores them, and how access is revoked. Local calculations, encryption and household sharing are separate features. An iCloud integration or security slogan alone does not establish the entire data path.')],
 'manual-budgeting-iphone': [('stronger technical guarantee against third-party exposure', 'Review analytics, advertising, bank connections, backups and chosen exports separately from local calculations. Collecting fewer financial details reduces what needs protecting, but a local-first label does not establish that every path stays on the device.')],
 'study-notes-privacy-ios': [('there\'s no cloud misconfiguration to worry about later', None)],
 'outfit-planner-privacy': [('Every risk covered here', None)],
 'transcription-accuracy-offline': [('Verifying offline claims involves disconnecting', 'After required setup, disconnect cellular and Wi-Fi and test the exact transcription feature with non-sensitive audio. Record the result and conditions. This checks offline functionality in that test; it does not establish that no later upload, sync or export can happen.')],
 'personal-crm-vs-contacts': [('there\'s no database to breach', 'Local processing can reduce a remote processing path. The device database, account access, backups, optional connections and exported copies still need protection. Check which convenience features require a service rather than assuming the entire relationship record stays local.')],
 'strength-coach-privacy': [('A newer technique pushes privacy further', None),('Zero-knowledge methods can verify outcomes', None),('Smaller on-device models trade some personalization depth', None),('your on-device privacy guarantee has a hole', 'Check the path from each sensor and wearable to the coaching app. A connected device may use its own account, sync service and retention policy.'),('Private fitness tracking with zero-knowledge machine learning', None)],
 'budgeting-for-freelancers-privacy': [('Local-first tools store your data on your device by default', 'A local-first design does not establish one universal sync default. Record the application’s storage, backup, bank provider and export destinations separately. Check whether a bank connection uses a token or credentials, what data it accesses and how it is revoked.'),('None of these laws require you as a freelancer', None)],
 'gym-log-privacy-ios': [('makes them noticeably faster', 'Compare recording effort and recovery, not an unmeasured speed claim. Check whether your log stays in an app database, syncs to an account or writes data to Health. An export must be checked for included records and attachments before relying on it as a backup.'),('eliminates most of the attack surface', None)],
 'podcast-transcription-privacy': [('their absence is a real signal', 'An independent audit or certification can provide evidence within its stated scope and period. Read what it actually covers; its presence does not guarantee security, and its absence alone does not establish that a product is unsafe.')],
 'stop-apps-tracking-iphone': [('location data flows only when the app is open and active', 'Location authorization has OS-defined behavior, including foreground and permitted background cases. Read the current explanation for your selected authorization; do not treat the label as a complete traffic or retention policy.')],
 'iphone-privacy-settings': [('When an app requests a sensitive permission', 'Permission choices depend on the resource and OS version. Review Location, Photos, Contacts, Microphone and Camera separately, selecting only the access the intended feature needs.'),('there\'s no server to breach and no telemetry stream', None),('Local processing means there\'s no server-side log', None)],
 'personal-crm-privacy-ios': [('zero-knowledge design means they can\'t read it', 'For encrypted sync, check who holds decryption keys, which metadata remains visible and how recovery works. A zero-knowledge label does not establish anonymity or describe every connected feature.')],
 'gratitude-journal-privacy': [('the strongest privacy posture available', None)],
 'closet-app-privacy': [('only one of them is guaranteed to happen automatically', 'Deleting a local record, removing a server account and clearing backups are separate actions. Consult the service’s deletion and export process and applicable regional rules; do not assume that uninstalling an app removes every copy.')],
 'on-device-vs-cloud-ai': [('No network call happens during inference', 'On-device inference runs the model computation on local hardware. Cloud inference runs that computation remotely. Setup, tools, telemetry, storage and synchronization can still create network activity around either workflow, so document them independently.')],
 'offline-first-apps-meaning': [('No data transit. Nothing about your finances', None)],
 'apple-relay-vs-vpn': [('That\'s a structural guarantee', 'Apple describes Private Relay as separating identity and browsing destinations for covered Safari traffic. A VPN has a different scope and trust model. Review the supported traffic, provider, account, region and logging policy for the actual service; neither makes a person anonymous to every website.')],
 'app-privacy-labels-explained': [('Label: likely no data types required', 'An on-device speech model does not determine the entire privacy label. Assess data collected through the app and its partners, accounts, analytics and optional features under Apple’s current disclosure rules rather than guessing a label from one processing step.'),('a genuine trust signal to privacy-conscious users', 'A privacy label is a developer disclosure to compare with the policy and actual features. It is not an independent audit or proof that no data can leave a device.')],
 'on-device-ai-explained': [('No network hop, no third-party server in the data path', 'On-device AI describes where model inference executes. It does not by itself specify model downloads, retrieval tools, analytics, sync, backups or exports. Inspect those paths separately.')],
 'delete-app-data-ios': [('Deleting an app is the only guaranteed way', 'Delete App removes the application and its associated local app data; Offload App preserves documents and data for reinstallation. Neither establishes removal of separate cloud accounts, exports, backups, shared containers or other retained credentials. Review each relevant copy and the app’s own deletion procedure.')],
 'capsule-wardrobe-guide': [('No upload, no cloud dependency, no external data path', None)],
}

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--input',type=Path,required=True);p.add_argument('--output',type=Path,required=True);args=p.parse_args()
    articles=json.loads(args.input.read_text());total=0
    for a in articles:
        if 'replacement' in a['review']:continue
        rules=RULES.get(a['slug'],[])
        if not rules:continue
        body,separator,tail=a['htmlContent'].partition('<h2 id="current-studio-product-status">')
        root=r.imp.parse_document(body);applied=[]
        def transform(n):
            if isinstance(n,str):return n
            t=r.imp.clean_text(n.text())
            if n.tag in {'p','li','blockquote'}:
                for old,new in rules:
                    if old in t:
                        applied.append(old)
                        if new is None:return None
                        return r.Node(n.tag,{},[new])
            n.children=[v for c in n.children if (v:=transform(c)) is not None]
            return n
        root=transform(root)
        a['htmlContent']=''.join(r.serialize(n) for n in root.children)+separator+tail
        if applied:
            a['corrections'].append('Second-pass factual review corrected specific architecture, permission, security or evidence claims: '+'; '.join(sorted(set(applied)))+'.')
            a['review']['specificFactualCorrections']=sorted(set(applied));total+=len(applied)
    args.output.write_text(json.dumps(articles,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({'correctedBlocks':total,'articlesWithSpecificDecisions':sum(bool(a['review'].get('specificFactualCorrections')) for a in articles)}))

if __name__=='__main__':main()
