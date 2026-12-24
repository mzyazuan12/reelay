#!/usr/bin/env python3
"""Builds "Send to Claude.shortcut", the share button. Only needed when changing it: the signed file is in the repo.

What the button does: take the link from the shared reel, save it as a small text file in iCloud Drive's Shortcuts
folder, and say so. Reelay on the Mac picks the file up from there.
"""
import pathlib
import plistlib
import subprocess
import tempfile

HERE = pathlib.Path(__file__).parent
TEXT, FILE = 'A1B7C0DE-0002-4000-8000-000000000002', 'A1B7C0DE-0003-4000-8000-000000000003'


def attachment(value):
    return {'Value': value, 'WFSerializationType': 'WFTextTokenAttachment'}


def output(uuid, name):
    return {'Type': 'ActionOutput', 'OutputUUID': uuid, 'OutputName': name}


def text_with(*parts):
    """Text made of plain strings and variables."""
    string, variables = '', {}
    for part in parts:
        if isinstance(part, dict):
            variables['{%d, 1}' % len(string)] = part
            part = '\ufffc'  # marks where the variable goes
        string += part
    return {'Value': {'string': string, 'attachmentsByRange': variables}, 'WFSerializationType': 'WFTextTokenString'}


def action(name, **parameters):
    return {'WFWorkflowActionIdentifier': f'is.workflow.actions.{name}', 'WFWorkflowActionParameters': parameters}


NOW = {'Type': 'CurrentDate', 'Aggrandizements': [{'Type': 'WFDateFormatVariableAggrandizement', 'WFDateFormatStyle': 'Custom', 'WFDateFormat': 'yyyyMMddHHmmssSSS', 'WFISO8601IncludeTime': False}]}

SHARED = {'Type': 'ExtensionInput'}
SHARED_URL = {'Type': 'ExtensionInput', 'Aggrandizements': [{'Type': 'WFCoercionVariableAggrandizement', 'CoercionItemClass': 'WFURLContentItem'}]}

shortcut = {
    'WFWorkflowName': 'Send to Claude',
    'WFWorkflowClientVersion': '2605.0.5',
    'WFWorkflowMinimumClientVersion': 900,
    'WFWorkflowMinimumClientVersionString': '900',
    'WFWorkflowIcon': {'WFWorkflowIconStartColor': 2071128575, 'WFWorkflowIconGlyphNumber': 59771},
    'WFWorkflowTypes': ['ActionExtension'],
    'WFWorkflowInputContentItemClasses': ['WFURLContentItem', 'WFStringContentItem', 'WFRichTextContentItem', 'WFSafariWebPageContentItem'],
    'WFWorkflowOutputContentItemClasses': [],
    'WFWorkflowHasShortcutInputVariables': True,
    'WFWorkflowHasOutputFallback': False,
    # Opened without sharing anything: use a copied link instead.
    'WFWorkflowNoInputBehavior': {'Name': 'WFWorkflowNoInputBehaviorGetClipboard', 'Parameters': {}},
    'WFWorkflowImportQuestions': [],
    'WFQuickActionSurfaces': [],
    'WFWorkflowActions': [
        # Both forms, because apps share links as text or as a web address. Reelay takes the first link it finds.
        # (The "Get URLs from Input" action returned nothing when tested.)
        action('gettext', UUID=TEXT, WFTextActionText=text_with(SHARED, '\n', SHARED_URL)),
        action('setitemname', UUID=FILE, WFInput=attachment(output(TEXT, 'Text')), WFName=text_with('reelay-', NOW)),
        action('documentpicker.save', WFInput=attachment(output(FILE, 'Renamed Item')), WFAskWhereToSave=False, WFFileDestinationPath='', WFSaveFileOverwrite=False),
        action('notification', WFNotificationActionTitle='Sent to Claude', WFNotificationActionBody='Your Mac will take it from here.', WFNotificationActionSound=False),
    ],
}

with tempfile.TemporaryDirectory() as folder:
    draft = pathlib.Path(folder) / 'Send to Claude.shortcut'
    draft.write_bytes(plistlib.dumps(shortcut, fmt=plistlib.FMT_BINARY))
    subprocess.run(['shortcuts', 'sign', '--mode', 'anyone', '--input', draft, '--output', HERE / 'Send to Claude.shortcut'], check=True)
print('Built', HERE / 'Send to Claude.shortcut')
