"""API contract tests. No external calls or real distress messages."""
import json
import os
import tempfile
import unittest
import uuid
from pathlib import Path
from unittest.mock import Mock, patch

from fastapi.testclient import TestClient
import config
from reliefrank import store
from reliefrank.local import read_message


class RescueTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.dir = Path(folder.name)
        data = patch.multiple(config, DATA_DIR=self.dir, DB_PATH=self.dir / 'test.db', AGENCIES='[]')
        data.start()
        self.addCleanup(data.stop)
        from server import api
        self.api = api
        self.api.reports.clear()
        self.client = TestClient(api.app)
        self.addCleanup(self.client.close)
        self.auth = {'Authorization': 'Bearer ' + api.desk_key}
        self.signal = {'id': str(uuid.uuid4()), 'created': '2026-12-28T13:10:12Z', 'people': 3,
                       'point': {'lat': 9.95, 'lon': 76.27}, 'risk': ['medical', 'trapped'],
                       'note': 'Synthetic test'}
        store.init_db()

    def submit(self, **fields):
        return self.client.post('/api/sos', json={**self.signal, **fields})

    def test_auth_and_minimal_receipt(self):
        self.assertEqual(self.client.get('/api/cases').status_code, 401)
        self.assertEqual(self.client.post('/api/messages', json={'text':'test'}).status_code, 401)
        self.assertEqual(set(self.submit().json()), {'received', 'status', 'received_at'})
        self.assertNotIn('point', self.client.get('/api/health').text)

    def test_retries_are_idempotent(self):
        self.assertEqual(self.submit().json(), self.submit().json())
        self.assertEqual(self.submit(note='changed').status_code, 409)
        self.assertEqual(len(store.list_cases()), 1)
        self.assertGreaterEqual(store.list_cases()[0].score, 40)

    def test_bad_reports(self):
        for d in [dict(point=None), dict(point={'lat':95,'lon':2}),dict(risk=['invalid']),
                  dict(people=-2), dict(note='t'*601),dict(phone='text'),dict(id='invalid')]:
            self.assertEqual(self.submit(**d).status_code, 422)
        self.assertFalse(store.list_cases())

    def test_status_and_call(self):
        self.submit()
        url='/api/cases/'+store.list_cases()[0].case_id
        self.assertIn('phone number', self.client.get(url, headers=self.auth).json()['call_script'])
        self.client.patch(url, headers=self.auth, json={'status':'assigned'}).raise_for_status()
        r=self.client.get('/api/receipt', headers={'X-Receipt':self.signal['id']})
        self.assertEqual(r.json()['status'], 'assigned')
        self.assertEqual(self.submit().json()['status'], 'assigned')

    def test_roads_expire(self):
        road={'lat':9.9,'lon':76.2,'kind':'Closed','name':'Test road'}
        self.client.post('/api/roads', headers=self.auth, json=road).raise_for_status()
        self.assertEqual(len(self.api.health()['roads']), 1)
        with patch('server.api.time.time',return_value=10**11):
            self.assertFalse(self.api.health()['roads'])

    def test_traffic_offline_and_connected(self):
        url='/api/traffic/2916/1933.png'
        with patch.object(self.api,'traffic_key',None):
            self.assertEqual(self.client.get(url).status_code,503)
        with patch.object(self.api,'traffic_key','test'), patch('server.api.requests.get') as get:
            get.return_value=Mock(status_code=200,content=b'\x89PNGtest')
            r=self.client.get(url)
            self.assertEqual(r.headers['cache-control'],'no-store')
            self.assertEqual(r.headers['content-type'],'image/png')
            get.return_value=Mock(status_code=403,content=b'error')
            self.assertEqual(self.client.get(url).status_code,502)

    def test_agency_radius_confirmation(self):
        self.submit()
        c=store.list_cases()[0]
        url='/api/cases/'+c.case_id+'/forward'
        partner=dict(name='Desk',lat=10,lon=76.3,radius_km=20,url='https://test.invalid/',token_env='RR_TEST')
        config.AGENCIES=json.dumps([partner])
        def relay():
            return self.client.post(url,headers=self.auth,params={'partner':'Desk'})
        with patch.dict(os.environ,RR_TEST='unit'), patch('server.relay.requests.post') as post:
            post.return_value.status_code=200
            post.return_value.json.return_value={'accepted':True,'case_id':'wrong'}
            self.assertEqual(relay().status_code,502)
            post.return_value.json.return_value={'accepted':True,'case_id':c.case_id}
            self.assertEqual(relay().status_code,200)
            self.assertEqual(relay().status_code,200)
            self.assertEqual(self.submit().json()['partners'][0]['partner'],'Desk')
            config.AGENCIES=json.dumps([{**partner,'name':'Far','radius_km':1}])
            self.assertEqual(self.client.post(url,headers=self.auth,params={'partner':'Far'}).status_code,409)
            self.assertEqual(post.call_count,2)

    def test_keyword_fallback(self):
        data=read_message("Test only 3 people trapped at Aluva with infant")
        self.assertEqual(data["location_text"],"Aluva")
        self.assertTrue(data["trapped"])
        self.assertEqual(data["vulnerable"],["infant"])

if __name__=='__main__':
    unittest.main()
