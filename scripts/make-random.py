import plistlib,uuid
u=str(uuid.uuid4()).upper()
def action(name,**params):return dict(WFWorkflowActionIdentifier='is.workflow.actions.'+name,WFWorkflowActionParameters=params)
def token(text):return dict(WFSerializationType='WFTextTokenString',Value=dict(string=text,attachmentsByRange={}))
ref=token('\ufffc')
ref['Value']['attachmentsByRange']['{0, 1}']=dict(Type='ActionOutput',OutputUUID=u,OutputName='Text')
headers=dict(WFSerializationType='WFDictionaryFieldValue',Value=dict(WFDictionaryFieldValueItems=[dict(WFItemType=0,WFKey=token('X-Stride-Key'),WFValue=ref)]))
actions=[
action('gettext',WFTextActionText='PASTE_STRIDE_KEY',UUID=u),
action('downloadurl',WFURL='https://stride.ankitpoudyal.com/api/reminders',WFHTTPMethod='POST',WFHTTPBodyType='JSON',WFHTTPHeaders=headers),
action('nothing')]
shortcut=dict(WFWorkflowActions=actions,WFWorkflowClientVersion='3400',WFWorkflowMinimumClientVersion=900,WFWorkflowMinimumClientVersionString='900',WFWorkflowIcon=dict(WFWorkflowIconGlyphNumber=61440,WFWorkflowIconStartColor=4282601983),WFWorkflowImportQuestions=[dict(ActionIndex=0,Category='Parameter',ParameterKey='WFTextActionText',Text='Paste your private reminder key from Stride Settings → Reminders. Keep it private.',DefaultValue='')],WFWorkflowTypes=[],WFWorkflowInputContentItemClasses=[])
from pathlib import Path
w=shortcut
headers=actions[1]['WFWorkflowActionParameters']['WFHTTPHeaders']['Value']['WFDictionaryFieldValueItems']
for i,key in enumerate(['X-Stride-Afternoon','X-Stride-Evening']):
 u=str(uuid.uuid4()).upper()
 actions.insert(i+1,dict(WFWorkflowActionIdentifier='is.workflow.actions.number.random',WFWorkflowActionParameters=dict(UUID=u,WFRandomNumberMinimum='0',WFRandomNumberMaximum='149')))
 def token(text,attachments):return dict(WFSerializationType='WFTextTokenString',Value=dict(string=text,attachmentsByRange=attachments))
 headers.append(dict(WFItemType=0,WFKey=token(key,{}),WFValue=token('\ufffc',{'{0, 1}':dict(Type='ActionOutput',OutputUUID=u,OutputName='Random Number')})))
Path('dist').mkdir(exist_ok=True)
Path('dist/Stride Random.shortcut').write_bytes(plistlib.dumps(w,fmt=plistlib.FMT_BINARY))
