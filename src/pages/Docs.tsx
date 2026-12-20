import { Alert, Table, Typography } from 'antd'

const { Paragraph, Text } = Typography
const endpoints = [
  { path: 'POST /oauth/authorize', use: '申请网页授权链接', request: '{"state":"…","code_challenge":"…","code_challenge_method":"S256"}', response: '{"authorize_url":"https://…","expires_in":60}' },
  { path: 'POST /oauth/exchange', use: '兑换本次微信身份', request: '{"code":"…","code_verifier":"…"}', response: '{"appid":"…","openid":"…","unionid":null}' },
  { path: 'POST /jssdk/sign', use: '签名当前页面', request: '{"url":"https://example.com/?from=menu"}', response: '{"appId":"…","timestamp":1700000000,"nonceStr":"…","signature":"…"}' },
]

export function Docs() {
  return <article className="docs">
    <div className="page-heading"><h1>接口文档</h1></div>
    <Alert type="info" showIcon title="向管理员确认当前环境的开放接口 HTTPS 地址，并在后端保管 AccessSecret。" />
    <h2>请求签名</h2>
    <Paragraph>使用无查询串的 POST，正文为 UTF-8 JSON。签名输入依次为方法、请求路径、AccessKey、Unix 秒时间戳、nonce、原始正文，以单个换行连接且末尾不追加换行。</Paragraph>
    <Paragraph>用 AccessSecret 的 UTF-8 字节计算 HMAC-SHA256，输出小写十六进制。发送 <Text code>X-Access-Key</Text>、<Text code>X-Timestamp</Text>、<Text code>X-Nonce</Text>、<Text code>X-Signature</Text>。nonce 取 16 字节随机数的小写十六进制，每次请求重新生成；时钟允许偏差 300 秒。</Paragraph>
    <h2>接口示例</h2>
    <Table className="table-panel" tableLayout="fixed" rowKey="path" size="small" pagination={false} dataSource={endpoints} columns={[
      { title: '序号', width: 72, render: (_, __, i) => i + 1 },
      { title: '接口', width: 208, render: (_, row) => <><Text code>{row.path}</Text><br />{row.use}</> },
      { title: '请求正文', render: (_, row) => <Text code>{row.request}</Text> },
      { title: '成功响应', render: (_, row) => <Text code>{row.response}</Text> },
    ]} />
    <h2>网页授权</h2>
    <Paragraph>接入方后端生成并绑定业务 state 和 PKCE 验证值。引导微信浏览器打开授权链接；OA 从 H5 返回到创建密钥时登记的业务回调地址，带业务 code 和原 state，或者 error 和原 state。后端核验 state 后，用同一把密钥和 verifier 在 60 秒内兑换。兑换结果未知时请重新发起授权。</Paragraph>
    <h2>JS-SDK 页面签名</h2>
    <Paragraph>取实际页面 URL，去掉 # 片段，保留路径、查询参数顺序和编码。页面来源必须已登记并符合微信安全域名配置。后端将签名响应交给页面调用 wx.config；不向页面传递 AccessSecret。</Paragraph>
    <h2>错误响应</h2>
    <Paragraph>错误返回 <Text code>{'{"error":"…"}'}</Text>：400 参数或兑换无效，401 签名或密钥无效，403 当前公众号或接口权限不足，503 依赖暂不可用。</Paragraph>
  </article>
}
